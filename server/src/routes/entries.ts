import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client.js';
import { dateToDay, dayToDate } from '../lib/dates.js';
import { prisma } from '../lib/prisma.js';
import { requireOwnerPassword } from '../lib/owner-password.js';
import { idParam, isoDay, taskList } from '../lib/validation.js';
import { HttpError } from '../middleware/errorHandler.js';

export const entriesRouter = Router();

const status = z.enum(['DRAFT', 'APPROVED']);

const listQuery = z
  .object({
    status: status.optional(),
    // A project id, or "none" for drafts that still need a project.
    project: z.union([z.literal('none'), z.coerce.number().int().positive()]).optional(),
    from: isoDay.optional(),
    to: isoDay.optional(),
    q: z.string().trim().max(200).optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: '"from" must be on or before "to"', path: ['from'] });

const createEntry = z.object({
  date: isoDay,
  projectId: z.number().int().positive(),
  tasks: taskList,
  // Work typed by hand is approved straight away unless asked otherwise.
  status: status.default('APPROVED'),
});

const updateEntry = z
  .object({
    date: isoDay,
    projectId: z.number().int().positive().nullable(),
    tasks: taskList,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

export const entryInclude = {
  project: { select: { id: true, name: true, color: true } },
  tasks: { orderBy: { order: 'asc' }, select: { id: true, text: true, order: true } },
} satisfies Prisma.EntryInclude;

type EntryWithRelations = Prisma.EntryGetPayload<{ include: typeof entryInclude }>;

export function toEntryDto(e: EntryWithRelations) {
  return {
    id: e.id,
    date: dateToDay(e.date),
    endDate: e.endDate ? dateToDay(e.endDate) : null,
    status: e.status,
    source: e.source,
    folder: e.folder,
    branch: e.branch,
    importBatchId: e.importBatchId,
    project: e.project,
    tasks: e.tasks,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  };
}

/** Task rows for an entry, numbered in the order given. */
function taskRows(tasks: string[]) {
  return tasks.map((text, order) => ({ text, order }));
}

entriesRouter.get('/', async (req, res) => {
  const query = listQuery.parse(req.query);

  const where: Prisma.EntryWhereInput = {
    status: query.status,
    projectId: query.project === 'none' ? null : query.project,
    date: query.from || query.to ? { gte: query.from && dayToDate(query.from), lte: query.to && dayToDate(query.to) } : undefined,
    // Search matches any task text, ignoring case.
    tasks: query.q ? { some: { text: { contains: query.q, mode: 'insensitive' } } } : undefined,
  };

  const entries = await prisma.entry.findMany({
    where,
    include: entryInclude,
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
  });
  res.json(entries.map(toEntryDto));
});

entriesRouter.get('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  const entry = await prisma.entry.findUniqueOrThrow({ where: { id }, include: entryInclude });
  res.json(toEntryDto(entry));
});

entriesRouter.post('/', async (req, res) => {
  const body = createEntry.parse(req.body);
  const entry = await prisma.entry.create({
    data: {
      date: dayToDate(body.date),
      projectId: body.projectId,
      status: body.status,
      source: 'MANUAL',
      tasks: { create: taskRows(body.tasks) },
    },
    include: entryInclude,
  });
  res.status(201).json(toEntryDto(entry));
});

entriesRouter.patch('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  const body = updateEntry.parse(req.body);
  const current = await prisma.entry.findUniqueOrThrow({ where: { id } });

  if (body.projectId === null && current.status === 'APPROVED') {
    throw new HttpError(400, 'An approved entry must keep a project');
  }

  const entry = await prisma.$transaction(async (tx) => {
    // tasks, when sent, replaces the whole list in the new order.
    if (body.tasks) {
      await tx.task.deleteMany({ where: { entryId: id } });
      await tx.task.createMany({ data: taskRows(body.tasks).map((t) => ({ ...t, entryId: id })) });
    }
    return tx.entry.update({
      where: { id },
      data: {
        date: body.date ? dayToDate(body.date) : undefined,
        // A multi-day entry moved on or past its last day becomes a single day.
        endDate: body.date && current.endDate && dateToDay(current.endDate) <= body.date ? null : undefined,
        projectId: body.projectId,
        // Bumps updatedAt even when only the tasks changed.
        updatedAt: new Date(),
      },
      include: entryInclude,
    });
  });
  res.json(toEntryDto(entry));
});

entriesRouter.delete('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  await prisma.entry.findUniqueOrThrow({ where: { id }, select: { id: true } });
  await requireOwnerPassword(req.body);
  await prisma.entry.delete({ where: { id } });
  res.status(204).end();
});

// Registered before "/:id/approve" only for readability; the paths differ anyway.
entriesRouter.post('/approve-all', async (_req, res) => {
  const result = await prisma.entry.updateMany({
    where: { status: 'DRAFT', projectId: { not: null } },
    data: { status: 'APPROVED' },
  });
  const skipped = await prisma.entry.count({ where: { status: 'DRAFT', projectId: null } });
  res.json({ approved: result.count, skipped });
});

entriesRouter.post('/:id/approve', async (req, res) => {
  const { id } = idParam.parse(req.params);
  const current = await prisma.entry.findUniqueOrThrow({ where: { id } });
  if (current.projectId === null) {
    throw new HttpError(400, 'Pick a project before approving this entry');
  }
  const entry = await prisma.entry.update({
    where: { id },
    data: { status: 'APPROVED' },
    include: entryInclude,
  });
  res.json(toEntryDto(entry));
});
