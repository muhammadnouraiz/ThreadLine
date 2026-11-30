import { Router } from 'express';
import { z } from 'zod';
import { dayToDate } from '../lib/dates.js';
import { normalizePath } from '../lib/folders.js';
import { prisma } from '../lib/prisma.js';
import { isoDay, taskList } from '../lib/validation.js';
import { matchFolder } from '../services/folder-match.js';

export const inboxRouter = Router();

const SOURCES = { 'claude-code': 'CLAUDE_CODE', antigravity: 'ANTIGRAVITY' } as const;

const inboxBody = z.object({
  source: z.enum(['claude-code', 'antigravity']),
  date: isoDay,
  folder: z.string().trim().min(1, 'folder is required').max(500),
  branch: z.string().trim().max(200).nullish(),
  tasks: taskList,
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
  const project = await matchFolder(folder);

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
      where: { date, source, status: 'DRAFT', ...scope },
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
        status: 'DRAFT',
        source,
        folder,
        branch: body.branch ?? null,
        tasks: { create: fresh.map((text, order) => ({ text, order })) },
      },
    });
    return { entryId: created.id, added: fresh.length };
  });

  res.status(result.added > 0 ? 201 : 200).json({
    status: 'ok',
    project: project?.name ?? null,
    entryId: result.entryId,
    added: result.added,
    skipped: body.tasks.length - result.added,
    ...(project ? {} : { note: 'No folder rule matched; pick the project in the Threadline inbox.' }),
  });
});
