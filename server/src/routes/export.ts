import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config.js';
import { isoDay } from '../lib/validation.js';
import { HttpError } from '../middleware/errorHandler.js';
import { buildBackup, buildWordReport, loadReportEntries } from '../services/exporter.js';

export const exportRouter = Router();

const docxQuery = z
  .object({
    from: isoDay.optional(),
    to: isoDay.optional(),
    // "1,4,7"; empty or absent means every project.
    projects: z
      .string()
      .optional()
      .transform((v) => (v ? v.split(',').filter(Boolean).map(Number) : []))
      .refine((ids) => ids.every((id) => Number.isInteger(id) && id > 0), 'Project ids must be numbers'),
    drafts: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: '"from" must be on or before "to"', path: ['from'] });

/** Safe for a file name: letters, digits, dash and underscore only. */
const fileSafe = (s: string) => s.replace(/[^A-Za-z0-9_-]+/g, '_');

exportRouter.get('/docx', async (req, res) => {
  const q = docxQuery.parse(req.query);
  const entries = await loadReportEntries({ from: q.from, to: q.to, projectIds: q.projects, includeDrafts: q.drafts });
  if (entries.length === 0) throw new HttpError(404, 'No entries match these options.');

  const buffer = await buildWordReport(entries, { author: env.reportAuthor, from: q.from, to: q.to });
  const from = q.from ?? entries[0].date;
  const to = q.to ?? entries[entries.length - 1].date;
  const fileName = `${fileSafe(env.reportAuthor)}_Work_Report_${from}_${to}.docx`;

  res
    .type('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    .attachment(fileName)
    .send(buffer);
});

exportRouter.get('/json', async (_req, res) => {
  const backup = await buildBackup();
  const fileName = `threadline-backup-${new Date().toISOString().slice(0, 10)}.json`;
  res.type('application/json').attachment(fileName).send(JSON.stringify(backup, null, 2));
});
