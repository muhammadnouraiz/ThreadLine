import { Router } from 'express';
import { z } from 'zod';
import { dayToDate } from '../lib/dates.js';
import { nextProjectColor } from '../lib/colors.js';
import { normalizePath } from '../lib/folders.js';
import { prisma } from '../lib/prisma.js';
import { isoDay, taskList } from '../lib/validation.js';
import { HttpError } from '../middleware/errorHandler.js';
import { matchFolder } from '../services/folder-match.js';

export const inboxRouter = Router();

const SOURCES = { 'claude-code': 'CLAUDE_CODE', antigravity: 'ANTIGRAVITY' } as const;

const inboxBody = z.object({
  source: z.enum(['claude-code', 'antigravity']),
  date: isoDay,
  folder: z.string().trim().min(1, 'folder is required').max(500),
  branch: z.string().trim().max(200).nullish(),
  tasks: taskList,
  // Chosen by the user in /worklog; when missing, the folder rules decide.
  projectId: z.number().int().positive().nullish(),
  // Project description, used once: only saved when the project has none yet.
  summary: z.string().trim().max(5000).nullish(),
});


/** Active projects for /worklog to offer, plus the one the folder rules pick (if any). */
inboxRouter.get('/projects', async (req, res) => {
  const folder = typeof req.query.folder === 'string' ? req.query.folder : '';
  const [projects, matched] = await Promise.all([
    prisma.project.findMany({ where: { isActive: true }, select: { id: true, name: true, summary: true }, orderBy: { name: 'asc' } }),
    folder ? matchFolder(folder) : Promise.resolve(null),
  ]);
  res.json({
    projects: projects.map(({ summary, ...p }) => ({ ...p, hasDescription: Boolean(summary?.trim()) })),
    matched,
  });
});

const newProject = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  // The folder /worklog runs in; its last part becomes the project's folder rule.
  folder: z.string().trim().max(500).nullish(),
});

/** "D:/Work/Hive-Learning" -> "hive-learning"; null for a drive root or a very short name. */
function folderKeyword(folder: string | null | undefined): string | null {
  const last = normalizePath(folder ?? '').split('/').pop() ?? '';
  return last.length >= 3 && !last.endsWith(':') ? last : null;
}

/**
 * Creates a project from /worklog: name, an automatic color, and the folder's
 * name as its folder rule (unless another project already uses that keyword).
 * Reuses a project with the same name.
 */
inboxRouter.post('/projects', async (req, res) => {
  const { name, folder } = newProject.parse(req.body);
  const existing = await prisma.project.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } },
    select: { id: true, name: true },
  });
  if (existing) {
    res.json({ ...existing, created: false, folderRule: null });
    return;
  }
  const keyword = folderKeyword(folder);
  const taken = keyword ? await prisma.folderRule.findUnique({ where: { keyword } }) : null;
  const rule = keyword && !taken ? keyword : null;
  const project = await prisma.project.create({
    data: {
      name,
      color: await nextProjectColor(),
      ...(rule ? { folderRules: { create: [{ keyword: rule }] } } : {}),
    },
    select: { id: true, name: true },
  });
  res.status(201).json({ ...project, created: true, folderRule: rule });
});

/** Two bullets are the same when they differ only in case, spacing or a final period. */
function sameTask(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim();
}

/**
 * Claude Code's /worklog sends work here (the token is checked in app.ts).
 * Token check -> validate -> match folder to project -> find or create the draft
 * for date + project + source -> add the tasks that are not already there.
 */
inboxRouter.post('/', async (req, res) => {
  const body = inboxBody.parse(req.body);
  const source = SOURCES[body.source];
  const folder = normalizePath(body.folder);
  const date = dayToDate(body.date);
  const project = body.projectId
    ? await prisma.project.findUnique({ where: { id: body.projectId }, select: { id: true, name: true } })
    : await matchFolder(folder);
  if (body.projectId && !project) throw new HttpError(400, `No project with id ${body.projectId}`);

  // A project must have a description. If it has none yet, this request has to bring one.
  if (project && !body.summary) {
    const current = await prisma.project.findUnique({ where: { id: project.id }, select: { summary: true } });
    if (!current?.summary?.trim()) {
      throw new HttpError(
        400,
        `${project.name} has no project description yet. Send "summary": 1 to 3 plain sentences saying what the project is, who it is for and what it does (not the work done), then try again.`,
      );
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    // Serialize concurrent /worklog calls for the same draft so they merge.
    const lockKey = `inbox:${body.date}:${source}:${project ? `p${project.id}` : `f${folder}`}`;
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtext(${lockKey}))) AS l`;

    // With a project, one draft per date + project + source.
    // Without one, one draft per date + folder + source, so unmapped folders still merge.
    const scope = project ? { projectId: project.id } : { projectId: null, folder };

    // Bullets already logged that day for this project (or folder), drafts or approved.
    const sameDay = await tx.entry.findMany({
      where: { date, ...scope },
      select: { tasks: { select: { text: true } } },
    });
    const known = new Set(sameDay.flatMap((e) => e.tasks.map((t) => sameTask(t.text))));
    const fresh: string[] = [];
    for (const text of body.tasks) {
      const key = sameTask(text);
      if (!known.has(key)) {
        known.add(key);
        fresh.push(text);
      }
    }

    const draft = await tx.entry.findFirst({
      where: { date, source, ...scope },
      include: { tasks: { orderBy: { order: 'desc' }, take: 1, select: { order: true } } },
      orderBy: { id: 'asc' },
    });

    if (draft) {
      const start = (draft.tasks[0]?.order ?? -1) + 1;
      if (fresh.length) {
        await tx.task.createMany({ data: fresh.map((text, i) => ({ entryId: draft.id, text, order: start + i })) });
      }
      await tx.entry.update({
        where: { id: draft.id },
        data: { folder, branch: body.branch ?? draft.branch, updatedAt: new Date() },
      });
      return { entryId: draft.id, added: fresh.length };
    }

    if (fresh.length === 0) {
      // Everything sent is already logged for that day; nothing new to draft.
      return { entryId: null, added: 0 };
    }

    const created = await tx.entry.create({
      data: {
        date,
        projectId: project?.id ?? null,
        status: 'APPROVED',
        source,
        folder,
        branch: body.branch ?? null,
        tasks: { create: fresh.map((text, order) => ({ text, order })) },
      },
    });
    return { entryId: created.id, added: fresh.length };
  });

  // One-time description: fill it only if the project still has none.
  let descriptionSaved = false;
  if (project && body.summary) {
    const { count } = await prisma.project.updateMany({
      where: { id: project.id, OR: [{ summary: null }, { summary: '' }] },
      data: { summary: body.summary },
    });
    descriptionSaved = count > 0;
  }

  res.status(result.added > 0 ? 201 : 200).json({
    status: 'ok',
    project: project?.name ?? null,
    descriptionSaved,
    entryId: result.entryId,
    added: result.added,
    skipped: body.tasks.length - result.added,
    ...(project ? {} : { note: 'No folder rule matched; pick the project in the Threadline inbox.' }),
  });
});
