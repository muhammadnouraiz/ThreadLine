import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  WidthType,
} from 'docx';
import { BACKUP_VERSION, type BackupFile } from '../lib/backup.js';
import { dateToDay, dayToDate } from '../lib/dates.js';
import { prisma } from '../lib/prisma.js';

/**
 * Builds the Word report in the same layout as the original hand-written one:
 * title block, "Projects at a glance" table, "Summary by project", then the
 * "Daily log" grouped by week. Sizes are in half-points, spacing in twips.
 */

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

export interface ExportFilters {
  from?: string;
  to?: string;
  projectIds?: number[];
  includeDrafts: boolean;
}

interface ReportProject {
  id: number;
  name: string;
  color: string;
  summary: string | null;
}

interface ReportEntry {
  date: string;
  endDate: string | null;
  project: ReportProject;
  tasks: string[];
}

export async function loadReportEntries(filters: ExportFilters): Promise<ReportEntry[]> {
  const rows = await prisma.entry.findMany({
    where: {
      // Only entries with a project can be printed under one.
      projectId: filters.projectIds?.length ? { in: filters.projectIds } : { not: null },
      status: filters.includeDrafts ? undefined : 'APPROVED',
      date: {
        gte: filters.from ? dayToDate(filters.from) : undefined,
        lte: filters.to ? dayToDate(filters.to) : undefined,
      },
    },
    include: {
      project: { select: { id: true, name: true, color: true, summary: true } },
      tasks: { orderBy: { order: 'asc' }, select: { text: true } },
    },
    // Oldest first, as in the report; same-day entries keep the order they were added.
    orderBy: [{ date: 'asc' }, { id: 'asc' }],
  });

  return rows.map((r) => ({
    date: dateToDay(r.date),
    endDate: r.endDate ? dateToDay(r.endDate) : null,
    project: r.project!,
    tasks: r.tasks.map((t) => t.text),
  }));
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const parts = (day: string) => {
  const d = dayToDate(day);
  return { d: d.getUTCDate(), m: d.getUTCMonth(), y: d.getUTCFullYear(), w: d.getUTCDay() };
};
const pad = (n: number) => String(n).padStart(2, '0');

/** "02 Nov 2026" */
function longDay(day: string): string {
  const { d, m, y } = parts(day);
  return `${pad(d)} ${MONTHS[m]} ${y}`;
}

/** "14 Sep 2026" for the title line (no padding there in the original). */
function titleDay(day: string): string {
  const { d, m, y } = parts(day);
  return `${d} ${MONTHS[m]} ${y}`;
}

function addDays(day: string, n: number): string {
  const d = dayToDate(day);
  d.setUTCDate(d.getUTCDate() + n);
  return dateToDay(d);
}

function weekStart(day: string): string {
  return addDays(day, -((parts(day).w + 6) % 7));
}

/** "Week of 14 Sep – 20 Sep" */
function weekLabel(monday: string): string {
  const a = parts(monday);
  const b = parts(addDays(monday, 6));
  return `Week of ${a.d} ${MONTHS[a.m]} – ${b.d} ${MONTHS[b.m]}`;
}

/** Table and summary period: "17 Sep - 03 Nov", "02 - 05 Nov", "05 Nov". */
function period(first: string, last: string): string {
  const a = parts(first);
  const b = parts(last);
  if (first === last) return `${pad(a.d)} ${MONTHS[a.m]}`;
  if (a.y !== b.y) return `${longDay(first)} - ${longDay(last)}`;
  if (a.m === b.m) return `${pad(a.d)} - ${pad(b.d)} ${MONTHS[b.m]}`;
  return `${pad(a.d)} ${MONTHS[a.m]} - ${pad(b.d)} ${MONTHS[b.m]}`;
}

/** Day heading parts: ["06–07 Oct 2026", "Tuesday and Wednesday"]. */
function dayHeading(e: ReportEntry): [string, string] {
  if (!e.endDate || e.endDate <= e.date) return [longDay(e.date), WEEKDAYS[parts(e.date).w]];
  const a = parts(e.date);
  const b = parts(e.endDate);
  const sameMonth = a.m === b.m && a.y === b.y;
  const dates = sameMonth ? `${pad(a.d)}–${longDay(e.endDate)}` : `${longDay(e.date)} – ${longDay(e.endDate)}`;
  const days = Math.round((dayToDate(e.endDate).getTime() - dayToDate(e.date).getTime()) / 86_400_000) + 1;
  return [dates, `${WEEKDAYS[a.w]} ${days === 2 ? 'and' : 'to'} ${WEEKDAYS[b.w]}`];
}

/** The project color without "#", uppercase, as Word wants it. */
function hex(color: string): string {
  return color.replace('#', '').toUpperCase();
}

/**
 * A pale tint of the project color for heading backgrounds: same hue, fixed
 * light saturation and lightness. Matches the original report's tints closely
 * (e.g. #1F4E79 -> #E8F0F8).
 */
function tint(color: string): string {
  const c = hex(color);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = d === 0 ? 0 : 0.45; // gray stays gray
  const l = 0.935;

  // HSL -> RGB
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)]
    .map((v) => Math.round(v * 255).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

// ---------------------------------------------------------------------------
// Document pieces
// ---------------------------------------------------------------------------

const FONT = 'Calibri';
const INK = '1F2D3D';
const MUTED = '6B7280';
const RULE = 'D5DBE1';
const TEXT_WIDTH = 9026; // A4 width minus 1" margins, in twips

const run = (text: string, opts: Partial<ConstructorParameters<typeof TextRun>[0] & object> = {}) =>
  new TextRun({ text, font: FONT, size: 21, ...(opts as object) });

function heading1(text: string, before: number, after: number): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before, after },
    children: [run(text, { bold: true, color: INK, size: 30 })],
  });
}

function bullet(text: string, justified: boolean): Paragraph {
  return new Paragraph({
    numbering: { reference: 'bullets', level: 0 },
    spacing: { after: 40, line: 252 },
    alignment: justified ? AlignmentType.JUSTIFIED : AlignmentType.LEFT,
    children: [run(text)],
  });
}

function titleBlock(author: string, from: string, to: string, entryCount: number, projectCount: number): Paragraph[] {
  return [
    new Paragraph({
      spacing: { after: 40 },
      children: [run('WORK REPORT', { bold: true, color: MUTED, size: 20, characterSpacing: 60 })],
    }),
    new Paragraph({
      spacing: { after: 60 },
      children: [run(author, { bold: true, color: INK, size: 52 })],
    }),
    new Paragraph({
      spacing: { after: 280 },
      border: { bottom: { style: BorderStyle.SINGLE, color: INK, size: 12, space: 8 } },
      children: [
        run(
          `${titleDay(from)} – ${titleDay(to)}  •  ${entryCount} ${entryCount === 1 ? 'entry' : 'entries'} across ${projectCount} ${projectCount === 1 ? 'project' : 'projects'}`,
          { color: MUTED, size: 24 },
        ),
      ],
    }),
  ];
}

interface ProjectStats {
  project: ReportProject;
  first: string;
  last: string;
  count: number;
}

function glanceTable(stats: ProjectStats[]): Table {
  const widths = [4300, 3000, 1726];
  const cellBorders = {
    top: { style: BorderStyle.SINGLE, color: RULE, size: 4 },
    left: { style: BorderStyle.SINGLE, color: RULE, size: 4 },
    bottom: { style: BorderStyle.SINGLE, color: RULE, size: 4 },
    right: { style: BorderStyle.SINGLE, color: RULE, size: 4 },
  };
  const margins = { top: 70, bottom: 70, left: 130, right: 130 };

  const cell = (child: TextRun, width: number, fill?: string) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: cellBorders,
      margins,
      shading: fill ? { type: ShadingType.CLEAR, fill, color: 'auto' } : undefined,
      children: [new Paragraph({ children: [child] })],
    });

  const header = new TableRow({
    tableHeader: true,
    children: ['Project', 'Period', 'Daily entries'].map((label, i) =>
      cell(run(label, { bold: true, color: 'FFFFFF' }), widths[i], INK),
    ),
  });

  const rows = stats.map(
    (s) =>
      new TableRow({
        cantSplit: true,
        children: [
          cell(run(s.project.name, { bold: true, color: hex(s.project.color) }), widths[0], tint(s.project.color)),
          cell(run(period(s.first, s.last)), widths[1]),
          cell(run(String(s.count)), widths[2]),
        ],
      }),
  );

  return new Table({
    width: { size: TEXT_WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    rows: [header, ...rows],
  });
}

function summarySection(stats: ProjectStats[]): Paragraph[] {
  const withSummary = stats.filter((s) => s.project.summary?.trim());
  if (withSummary.length === 0) return [];

  const out: Paragraph[] = [heading1('Summary by project', 360, 120)];
  for (const s of withSummary) {
    const color = hex(s.project.color);
    out.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        keepNext: true,
        border: { left: { style: BorderStyle.SINGLE, color, size: 24, space: 8 } },
        shading: { type: ShadingType.CLEAR, fill: tint(s.project.color), color: 'auto' },
        spacing: { before: 220, after: 90 },
        indent: { left: 140 },
        children: [
          run(s.project.name, { bold: true, color, size: 25 }),
          run(`   ${period(s.first, s.last)}`, { color: MUTED, size: 20 }),
        ],
      }),
    );
    for (const line of s.project.summary!.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
      out.push(bullet(line, false));
    }
  }
  return out;
}

function dailyLog(entries: ReportEntry[]): Paragraph[] {
  const out: Paragraph[] = [
    heading1('Daily log', 400, 100),
    new Paragraph({
      spacing: { after: 120 },
      children: [run('Days with no work recorded are left out (weekends and a few weekdays).', { italics: true, color: MUTED })],
    }),
  ];

  let currentWeek = '';
  for (const e of entries) {
    const monday = weekStart(e.date);
    if (monday !== currentWeek) {
      currentWeek = monday;
      out.push(
        new Paragraph({
          keepNext: true,
          border: { bottom: { style: BorderStyle.SINGLE, color: INK, size: 6, space: 3 } },
          spacing: { before: 300, after: 110 },
          children: [run(weekLabel(monday), { bold: true, color: INK, size: 24 })],
        }),
      );
    }

    const [dates, weekdays] = dayHeading(e);
    const color = hex(e.project.color);
    out.push(
      new Paragraph({
        keepNext: true,
        border: { left: { style: BorderStyle.SINGLE, color, size: 24, space: 8 } },
        shading: { type: ShadingType.CLEAR, fill: tint(e.project.color), color: 'auto' },
        tabStops: [{ type: TabStopType.RIGHT, position: 8886 }],
        spacing: { before: 140, after: 60 },
        indent: { left: 140 },
        children: [
          run(dates, { bold: true, color: INK, size: 22 }),
          run(`  •  ${weekdays}`, { color: MUTED, size: 20 }),
          run(`\t${e.project.name}`, { bold: true, color, size: 20 }),
        ],
      }),
    );
    for (const task of e.tasks) out.push(bullet(task, true));
  }
  return out;
}

function footer(author: string): Footer {
  return new Footer({
    children: [
      new Paragraph({
        border: { top: { style: BorderStyle.SINGLE, color: RULE, size: 4, space: 6 } },
        tabStops: [{ type: TabStopType.RIGHT, position: TEXT_WIDTH }],
        children: [
          run(`Work Report • ${author}`, { color: MUTED, size: 18 }),
          new TextRun({ children: ['\tPage ', PageNumber.CURRENT], font: FONT, color: MUTED, size: 18 }),
        ],
      }),
    ],
  });
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

export async function buildWordReport(
  entries: ReportEntry[],
  opts: { author: string; from?: string; to?: string },
): Promise<Buffer> {
  // The title shows the requested range, or the span of the entries.
  const from = opts.from ?? entries[0].date;
  const to = opts.to ?? entries.reduce((max, e) => ((e.endDate ?? e.date) > max ? (e.endDate ?? e.date) : max), entries[0].date);

  const byProject = new Map<number, ProjectStats>();
  for (const e of entries) {
    const last = e.endDate ?? e.date;
    const s = byProject.get(e.project.id);
    if (s) {
      s.count++;
      if (last > s.last) s.last = last;
    } else {
      byProject.set(e.project.id, { project: e.project, first: e.date, last, count: 1 });
    }
  }
  // Projects in the order they were created, which the Projects page controls
  // and a Word import sets to the original report's order.
  const stats = [...byProject.values()].sort((a, b) => a.project.id - b.project.id);

  const doc = new Document({
    creator: opts.author,
    title: `Work Report · ${opts.author}`,
    styles: { default: { document: { run: { font: FONT, size: 21 } } } },
    numbering: {
      config: [
        {
          reference: 'bullets',
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: '●',
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 720, hanging: 360 } } },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1200, right: 1440, bottom: 1200, left: 1440, header: 708, footer: 708 },
          },
        },
        footers: { default: footer(opts.author) },
        children: [
          ...titleBlock(opts.author, from, to, entries.length, stats.length),
          heading1('Projects at a glance', 120, 140),
          glanceTable(stats),
          ...summarySection(stats),
          ...dailyLog(entries),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

/** Everything in the database, in the format Import reads back. */
export async function buildBackup(): Promise<BackupFile> {
  const [projects, entries] = await Promise.all([
    prisma.project.findMany({ include: { folderRules: { orderBy: { keyword: 'asc' } } }, orderBy: { id: 'asc' } }),
    prisma.entry.findMany({
      include: { project: { select: { name: true } }, tasks: { orderBy: { order: 'asc' }, select: { text: true } } },
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
    }),
  ]);

  return {
    app: 'threadline',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    projects: projects.map((p) => ({
      name: p.name,
      color: p.color,
      summary: p.summary,
      isActive: p.isActive,
      folderRules: p.folderRules.map((r) => r.keyword),
    })),
    entries: entries.map((e) => ({
      date: dateToDay(e.date),
      endDate: e.endDate ? dateToDay(e.endDate) : null,
      project: e.project?.name ?? null,
      status: e.status,
      source: e.source,
      folder: e.folder,
      branch: e.branch,
      tasks: e.tasks.map((t) => t.text),
    })),
  };
}
