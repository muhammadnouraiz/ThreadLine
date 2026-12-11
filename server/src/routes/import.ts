import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { backupEntry, backupProject } from '../lib/backup.js';
import { idParam } from '../lib/validation.js';
import { prisma } from '../lib/prisma.js';
import { requireOwnerPassword } from '../lib/owner-password.js';
import { HttpError } from '../middleware/errorHandler.js';
import { buildPreview, parseDocx, parseJson, saveImport } from '../services/importer.js';

export const importRouter = Router();

/** Vercel rejects request bodies over 4.5 MB, so uploads stop at 4 MB. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, done) => {
    if (/\.(docx|json)$/i.test(file.originalname)) return done(null, true);
    done(new HttpError(400, 'Only .docx and .json files can be imported.'));
  },
});

const confirmBody = z.object({
  fileName: z.string().trim().min(1).max(255),
  kind: z.enum(['docx', 'json']),
  projects: z.array(backupProject).max(500),
  entries: z.array(backupEntry).min(1, 'Nothing to import').max(20_000),
});

/** Parse an uploaded file and compare it with the database. Saves nothing. */
importRouter.post('/preview', upload.single('file'), async (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, 'Choose a .docx or .json file to upload.');

  const isDocx = /\.docx$/i.test(file.originalname);
  let parsed;
  try {
    parsed = isDocx ? await parseDocx(file.buffer) : parseJson(file.buffer);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, isDocx ? 'Could not read this Word file. Is it a .docx saved by Word?' : 'Could not read this file.');
  }

  const preview = await buildPreview(parsed);
  res.json({ fileName: file.originalname, ...preview });
});

/** Save previewed entries as one ImportBatch. */
importRouter.post('/confirm', async (req, res) => {
  const body = confirmBody.parse(req.body);
  const result = await saveImport(body);
  res.status(201).json(result);
});

/** Past imports, newest first, with how many of their entries still exist. */
importRouter.get('/batches', async (_req, res) => {
  const batches = await prisma.importBatch.findMany({
    orderBy: { uploadedAt: 'desc' },
    include: { _count: { select: { entries: true } } },
  });
  res.json(
    batches.map((b) => ({
      id: b.id,
      fileName: b.fileName,
      createdCount: b.createdCount,
      skippedCount: b.skippedCount,
      uploadedAt: b.uploadedAt,
      remainingEntries: b._count.entries,
    })),
  );
});

/** Undo an import: deleting the batch deletes its entries and their tasks. */
importRouter.delete('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  const batch = await prisma.importBatch.findUniqueOrThrow({
    where: { id },
    include: { _count: { select: { entries: true } } },
  });
  await requireOwnerPassword(req.body);
  await prisma.importBatch.delete({ where: { id } });
  res.json({ removed: batch._count.entries });
});
