import express from 'express';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { entriesRouter } from './routes/entries.js';
import { projectsRouter } from './routes/projects.js';

/**
 * Builds the Express app without starting it, so the same app can run
 * locally (src/index.ts) and as a Vercel serverless function later.
 */
export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/projects', projectsRouter);
  app.use('/api/entries', entriesRouter);

  app.use('/api', notFound);
  app.use(errorHandler);

  return app;
}
