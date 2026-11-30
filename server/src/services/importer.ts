import JSZip from 'jszip';
import mammoth from 'mammoth';
import { backupFile, type BackupEntry, type BackupProject } from '../lib/backup.js';
import { dateToDay, dayToDate } from '../lib/dates.js';
import { normalizePath } from '../lib/folders.js';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/errorHandler.js';

/** What a file yields before anything is saved. */
export interface ParsedImport {
  kind: 'docx' | 'json';
  projects: BackupProject[];
  entries: BackupEntry[];
  warnings: string[];
}

// ---------------------------------------------------------------------------
// Word report
// ---------------------------------------------------------------------------

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/**
 * A day heading in the daily log:
 *   "14 Sep 2026 • Monday Hive Learning"
 *   "06–07 Oct 2026 • Tuesday and Wednesday Property Hive"   (one entry, two days)
 * Groups: start day, end day (optional), month, year, weekday text, project.
 */
const ENTRY_HEADING =
  /^(\d{1,2})(?:\s*[–-]\s*(\d{1,2}))?\s+([A-Za-z]{3,9})\.?\s+(\d{4})\s*•\s*([A-Za-z]+(?:\s+and\s+[A-Za-z]+)?)\s+(.+)$/;

const WEEK_HEADING = /^Week of\b/i;

interface Block {
  tag: string;
  text: string;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/** Paragraphs, headings and list items in document order, as plain text. */
function toBlocks(html: string): Block[] {
  const withoutTables = html.replace(/<table[\s\S]*?<\/table>/g, '');
  const blocks: Block[] = [];
  for (const match of withoutTables.matchAll(/<(p|h[1-6]|li)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const text = decodeEntities(match[2].replace(/<[^>]+>/g, ''))
      .replace(/[ \t]+/g, ' ')
      .replace(/ {2,}/g, '  ') // keep "two spaces" as a separator hint
      .trim();
    if (text) blocks.push({ tag: match[1], text });
  }
  return blocks;
}

function isoFromParts(day: number, monthName: string, year: number): string | null {
  const month = MONTHS[monthName.slice(0, 3).toLowerCase()];
  if (!month) return null;
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const d = dayToDate(iso);
  return dateToDay(d) === iso ? iso : null;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/**
 * Project colors, read from the raw Word XML (mammoth drops colors). In the
 * report each day heading has a colored left border and ends with a tab and
 * the project name: that border color becomes the project's color.
 */
async function readProjectColors(buffer: Buffer): Promise<Map<string, string>> {
  const colors = new Map<string, string>();
  try {
    const zip = await JSZip.loadAsync(buffer);
    const xml = await zip.file('word/document.xml')?.async('string');
    if (!xml) return colors;
    for (const [paragraph] of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
      const border = /<w:pBdr>[\s\S]*?<w:left [^>]*w:color="([0-9A-Fa-f]{6})"/.exec(paragraph);
      if (!border) continue;
      const text = [...paragraph.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
      const tab = text.lastIndexOf('\t');
      if (tab === -1) continue;
      const name = decodeEntities(text.slice(tab + 1)).trim();
      if (name && !colors.has(name.toLowerCase())) colors.set(name.toLowerCase(), `#${border[1].toLowerCase()}`);
    }
  } catch {
    // Colors are a nicety; the import works without them.
  }
  return colors;
}

export async function parseDocx(buffer: Buffer): Promise<ParsedImport> {
  const { value: html } = await mammoth.convertToHtml({ buffer });
  const colors = await readProjectColors(buffer);
  const blocks = toBlocks(html);

  const warnings: string[] = [];
  const entries: BackupEntry[] = [];
  const summaries = new Map<string, string[]>();

  let section: 'intro' | 'summary' | 'log' = 'intro';
  let summaryProject: string | null = null;
  let current: BackupEntry | null = null;

  const finishEntry = () => {
    if (!current) return;
    if (current.tasks.length === 0) {
      warnings.push(`${current.date} · ${current.project}: heading has no bullet points, skipped.`);
    } else {
      entries.push(current);
    }
    current = null;
  };

  for (const block of blocks) {
    const lower = block.text.toLowerCase();

    if (/^h[1-6]$/.test(block.tag) && lower === 'summary by project') {
      section = 'summary';
      continue;
    }
    if (/^h[1-6]$/.test(block.tag) && lower === 'daily log') {
      section = 'log';
      continue;
    }

    if (section === 'summary') {
      if (block.tag === 'h2' || block.tag === 'h3') {
        // "Property Hive   17 Sep - 03 Nov": the name is before the period.
        summaryProject = block.text.split(/ {2,}/)[0].trim();
        summaries.set(summaryProject, []);
      } else if (block.tag === 'li' && summaryProject) {
        summaries.get(summaryProject)!.push(block.text);
      }
      continue;
    }

    if (section !== 'log') continue;

    if (block.tag === 'li') {
      if (current) {
        (current as BackupEntry).tasks.push(block.text);
      } else {
        warnings.push(`Bullet with no day heading above it, skipped: "${block.text.slice(0, 80)}"`);
      }
      continue;
    }

    if (WEEK_HEADING.test(block.text) || lower.startsWith('days with no work')) continue;

    const m = ENTRY_HEADING.exec(block.text.replace(/ {2,}/g, ' '));
    if (m) {
      finishEntry();
      const [, startDay, endDay, monthName, year, weekdayText, projectName] = m;
      const date = isoFromParts(Number(startDay), monthName, Number(year));
      const endDate = endDay ? isoFromParts(Number(endDay), monthName, Number(year)) : null;
      if (!date || (endDay && (!endDate || endDate <= date))) {
        warnings.push(`Could not read the date in "${block.text}", skipped.`);
        continue;
      }
      const expected = WEEKDAYS[dayToDate(date).getUTCDay()];
      if (!weekdayText.toLowerCase().startsWith(expected)) {
        warnings.push(`${date} is a ${expected[0].toUpperCase()}${expected.slice(1)}, but the report says "${weekdayText}".`);
      }
      current = { date, endDate, project: projectName.trim(), tasks: [] };
      continue;
    }

    warnings.push(`Line not understood, skipped: "${block.text.slice(0, 80)}"`);
  }
  finishEntry();

  // Every project named in the log, with its summary when the report has one.
  // Projects are listed in the report's summary order (then any others in log
  // order) so they are created, and later exported, in the same order.
  const inLog = new Set(entries.map((e) => e.project!));
  const names = [...new Set([...[...summaries.keys()].filter((n) => inLog.has(n)), ...inLog])];
  const projects: BackupProject[] = names.map((name) => {
    const lines = summaries.get(name);
    return { name, color: colors.get(name.toLowerCase()), summary: lines?.length ? lines.join('\n') : null };
  });

  return { kind: 'docx', projects, entries, warnings };
}

// ---------------------------------------------------------------------------
// JSON backup
// ---------------------------------------------------------------------------

export function parseJson(buffer: Buffer): ParsedImport {
  let raw: unknown;
  try {
    raw = JSON.parse(buffer.toString('utf8'));
  } catch {
    throw new HttpError(400, 'This file is not valid JSON.');
  }
  const parsed = backupFile.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(400, 'This JSON file is not a Threadline backup (or is from a newer version).');
  }
  const { projects, entries } = parsed.data;

  // Entries may name projects the backup's project list lacks; add them.
  const known = new Set(projects.map((p) => p.name.toLowerCase()));
  const extra = [...new Set(entries.map((e) => e.project).filter((n): n is string => !!n && !known.has(n.toLowerCase())))];

  return {
    kind: 'json',
    projects: [...projects, ...extra.map((name) => ({ name }))],
    entries,
    warnings: [],
  };
}

// ---------------------------------------------------------------------------
// Preview: compare with the database, save nothing
// ---------------------------------------------------------------------------

/** Same day, same project and the same task texts in the same order. */
function entryKey(date: string, project: string | null, tasks: string[]): string {
  return [date, (project ?? '').toLowerCase(), ...tasks.map((t) => t.trim())].join('\u0001');
}

async function existingKeys(entries: BackupEntry[]): Promise<Set<string>> {
  if (entries.length === 0) return new Set();
  const days = entries.map((e) => e.date).sort();
  const rows = await prisma.entry.findMany({
    where: { date: { gte: dayToDate(days[0]), lte: dayToDate(days[days.length - 1]) } },
    select: {
      date: true,
      project: { select: { name: true } },
      tasks: { orderBy: { order: 'asc' }, select: { text: true } },
    },
  });
  return new Set(rows.map((r) => entryKey(dateToDay(r.date), r.project?.name ?? null, r.tasks.map((t) => t.text))));
}

/** Marks each entry as a duplicate (already in the database, or repeated in the file). */
async function markDuplicates(entries: BackupEntry[]): Promise<boolean[]> {
  const seen = await existingKeys(entries);
  return entries.map((e) => {
    const key = entryKey(e.date, e.project, e.tasks);
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  });
}

export async function buildPreview(parsed: ParsedImport) {
  if (parsed.entries.length === 0) {
    throw new HttpError(
      400,
      parsed.kind === 'docx'
        ? 'No entries found. The report needs a "Daily log" heading followed by day headings such as "14 Sep 2026 • Monday Hive Learning" with bullet points.'
        : 'This backup has no entries.',
    );
  }

  const duplicates = await markDuplicates(parsed.entries);
  const dbProjects = await prisma.project.findMany({ select: { name: true } });
  const dbNames = new Set(dbProjects.map((p) => p.name.toLowerCase()));

  const perProject = new Map<string, number>();
  for (const e of parsed.entries) {
    if (e.project) perProject.set(e.project, (perProject.get(e.project) ?? 0) + 1);
  }

  const projects = parsed.projects.map((p) => ({
    ...p,
    isNew: !dbNames.has(p.name.toLowerCase()),
    entryCount: perProject.get(p.name) ?? 0,
  }));

  const entries = parsed.entries.map((e, i) => ({ ...e, duplicate: duplicates[i] }));
  const duplicateCount = duplicates.filter(Boolean).length;

  return {
    kind: parsed.kind,
    projects,
    entries,
    warnings: parsed.warnings,
    counts: {
      entries: entries.length,
      new: entries.length - duplicateCount,
      duplicates: duplicateCount,
      projects: projects.length,
      newProjects: projects.filter((p) => p.isNew).length,
    },
  };
}

// ---------------------------------------------------------------------------
// Confirm: save as one ImportBatch
// ---------------------------------------------------------------------------

const PALETTE = ['#4f46e5', '#0891b2', '#16a34a', '#d97706', '#dc2626', '#9333ea', '#db2777', '#475569'];

export async function saveImport(input: {
  fileName: string;
  kind: 'docx' | 'json';
  projects: BackupProject[];
  entries: BackupEntry[];
}) {
  // Duplicates are checked again here; the preview may be stale.
  const duplicates = await markDuplicates(input.entries);
  const toCreate = input.entries.filter((_, i) => !duplicates[i]);

  return prisma.$transaction(
    async (tx) => {
      // 1. Projects: create the missing ones; fill empty summaries; add free folder rules.
      const existing = await tx.project.findMany({ include: { folderRules: true } });
      const byName = new Map(existing.map((p) => [p.name.toLowerCase(), p]));
      const takenKeywords = new Set(existing.flatMap((p) => p.folderRules.map((r) => r.keyword)));
      let colorIndex = existing.length;
      let projectsCreated = 0;

      const wanted = new Map<string, BackupProject>();
      for (const p of input.projects) wanted.set(p.name.toLowerCase(), p);
      for (const e of toCreate) {
        if (e.project && !wanted.has(e.project.toLowerCase())) wanted.set(e.project.toLowerCase(), { name: e.project });
      }

      const idByName = new Map<string, number>();
      for (const [key, p] of wanted) {
        const keywords = (p.folderRules ?? []).map(normalizePath).filter((k) => k && !takenKeywords.has(k));
        keywords.forEach((k) => takenKeywords.add(k));
        const found = byName.get(key);

        if (found) {
          idByName.set(key, found.id);
          const summary = !found.summary && p.summary ? p.summary : undefined;
          if (summary || keywords.length) {
            await tx.project.update({
              where: { id: found.id },
              data: { summary, folderRules: { create: keywords.map((keyword) => ({ keyword })) } },
            });
          }
        } else {
          const created = await tx.project.create({
            data: {
              name: p.name,
              color: p.color?.toLowerCase() ?? PALETTE[colorIndex++ % PALETTE.length],
              summary: p.summary || null,
              isActive: p.isActive ?? true,
              folderRules: { create: keywords.map((keyword) => ({ keyword })) },
            },
          });
          idByName.set(key, created.id);
          projectsCreated++;
        }
      }

      // 2. The batch, then its entries.
      const batch = await tx.importBatch.create({
        data: { fileName: input.fileName, createdCount: toCreate.length, skippedCount: input.entries.length - toCreate.length },
      });

      for (const e of toCreate) {
        const projectId = e.project ? idByName.get(e.project.toLowerCase())! : null;
        // Word imports are approved; a JSON restore keeps each entry's own status and source.
        const status = input.kind === 'json' ? (e.status ?? 'APPROVED') : 'APPROVED';
        await tx.entry.create({
          data: {
            date: dayToDate(e.date),
            endDate: e.endDate ? dayToDate(e.endDate) : null,
            projectId,
            status: projectId === null ? 'DRAFT' : status,
            source: input.kind === 'json' ? (e.source ?? 'IMPORT') : 'IMPORT',
            folder: e.folder ?? null,
            branch: e.branch ?? null,
            importBatchId: batch.id,
            tasks: { create: e.tasks.map((text, order) => ({ text, order })) },
          },
        });
      }

      return { batchId: batch.id, created: toCreate.length, skipped: input.entries.length - toCreate.length, projectsCreated };
    },
    // A few hundred inserts over a remote connection can take a while.
    { timeout: 60_000, maxWait: 10_000 },
  );
}
