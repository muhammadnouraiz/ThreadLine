import express from 'express';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { entriesRouter } from './routes/entries.js';
import { exportRouter } from './routes/export.js';
import { importRouter } from './routes/import.js';
import { projectsRouter } from './routes/projects.js';

/**
 * Builds the Express app without starting it, so the same app can run
 * locally (src/index.ts) and as a Vercel serverless function later.
 */
export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Large enough for an import confirm of a big JSON backup; below Vercel's 4.5 MB cap.
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/projects', projectsRouter);
  app.use('/api/entries', entriesRouter);
  app.use('/api/import', importRouter);
  app.use('/api/export', exportRouter);

  app.use('/api', notFound);
  app.use(errorHandler);

  return app;
}
