import { Router } from 'express';
import { z } from 'zod';
import { nextProjectColor } from '../lib/colors.js';
import { prisma } from '../lib/prisma.js';
import { requireOwnerPassword } from '../lib/owner-password.js';
import { normalizePath } from '../lib/folders.js';
import { hexColor, idParam } from '../lib/validation.js';
import { HttpError } from '../middleware/errorHandler.js';

export const projectsRouter = Router();

/** Folder keywords: normalized, blanks dropped, duplicates removed. */
const folderRules = z
  .array(z.string().max(200))
  .transform((list) => [...new Set(list.map(normalizePath).filter((k) => k.length > 0))]);

const createProject = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  color: hexColor.optional(),
  // An empty summary is stored as null, so the export skips it.
  summary: z
    .string()
    .trim()
    .max(5000)
    .nullish()
    .transform((s) => (s ? s : null)),
  isActive: z.boolean().optional(),
  folderRules: folderRules.optional(),
});

const updateProject = createProject.partial();

const projectInclude = {
  folderRules: { orderBy: { keyword: 'asc' } },
  _count: { select: { entries: true } },
} as const;

type ProjectWithRules = Awaited<ReturnType<typeof findProject>>;

function findProject(id: number) {
  return prisma.project.findUniqueOrThrow({ where: { id }, include: projectInclude });
}

function toDto(p: NonNullable<ProjectWithRules>) {
  return {
    id: p.id,
    name: p.name,
    color: p.color,
    summary: p.summary,
    isActive: p.isActive,
    createdAt: p.createdAt,
    folderRules: p.folderRules.map((r) => r.keyword),
    entryCount: p._count.entries,
  };
}

/** Refuse keywords that already point at a different project, naming that project. */
async function assertKeywordsFree(keywords: string[], projectId?: number) {
  if (keywords.length === 0) return;
  const taken = await prisma.folderRule.findFirst({
    where: { keyword: { in: keywords }, ...(projectId ? { projectId: { not: projectId } } : {}) },
    include: { project: { select: { name: true } } },
  });
  if (taken) {
    throw new HttpError(409, `Folder keyword "${taken.keyword}" already belongs to ${taken.project.name}`);
  }
}

async function assertNameFree(name: string, projectId?: number) {
  const existing = await prisma.project.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, ...(projectId ? { id: { not: projectId } } : {}) },
  });
  if (existing) throw new HttpError(409, `A project named "${existing.name}" already exists`);
}

projectsRouter.get('/', async (_req, res) => {
  const projects = await prisma.project.findMany({
    include: projectInclude,
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
  });
  res.json(projects.map(toDto));
});

projectsRouter.get('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  res.json(toDto(await findProject(id)));
});

projectsRouter.post('/', async (req, res) => {
  const body = createProject.parse(req.body);
  await assertNameFree(body.name);
  await assertKeywordsFree(body.folderRules ?? []);

  const project = await prisma.project.create({
    data: {
      name: body.name,
      color: body.color ?? (await nextProjectColor()),
      summary: body.summary,
      isActive: body.isActive,
      folderRules: { create: (body.folderRules ?? []).map((keyword) => ({ keyword })) },
    },
    include: projectInclude,
  });
  res.status(201).json(toDto(project));
});

projectsRouter.patch('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  const body = updateProject.parse(req.body);
  await prisma.project.findUniqueOrThrow({ where: { id } });
  if (body.name !== undefined) await assertNameFree(body.name, id);
  if (body.folderRules) await assertKeywordsFree(body.folderRules, id);

  const project = await prisma.$transaction(async (tx) => {
    // folderRules, when sent, replaces the whole list.
    if (body.folderRules) {
      await tx.folderRule.deleteMany({ where: { projectId: id } });
      await tx.folderRule.createMany({ data: body.folderRules.map((keyword) => ({ keyword, projectId: id })) });
    }
    return tx.project.update({
      where: { id },
      data: {
        name: body.name,
        color: body.color,
        // "summary" absent from the body means leave it alone.
        summary: 'summary' in req.body ? body.summary : undefined,
        isActive: body.isActive,
      },
      include: projectInclude,
    });
  });
  res.json(toDto(project));
});

projectsRouter.delete('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  await findProject(id); // 404 before asking for the password
  await requireOwnerPassword(req.body);
  // The project and everything logged under it: entries (their tasks cascade), then the project.
  const removed = await prisma.$transaction(async (tx) => {
    const { count } = await tx.entry.deleteMany({ where: { projectId: id } });
    await tx.project.delete({ where: { id } });
    return count;
  });
  res.json({ removedEntries: removed });
});
