import cookieParser from 'cookie-parser';
import express from 'express';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { requireLogin } from './middleware/requireLogin.js';
import { requireToken } from './middleware/requireToken.js';
import { authRouter } from './routes/auth.js';
import { entriesRouter } from './routes/entries.js';
import { exportRouter } from './routes/export.js';
import { importRouter } from './routes/import.js';
import { inboxRouter } from './routes/inbox.js';
import { projectsRouter } from './routes/projects.js';

/** The built Angular app (npm run build), same path from src/ and dist/. */
const CLIENT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../client/dist/client/browser');

/**
 * Builds the Express app without starting it, so the same app can run
 * locally (src/index.ts) and as a Vercel serverless function.
 */
export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Behind Vercel's proxy: trust its X-Forwarded-Proto so req.secure is true on HTTPS.
  app.set('trust proxy', 1);

  // Claude Code's /worklog: guarded by the Bearer token (not the login cookie),
  // checked before the body is even read.
  app.use('/api/inbox', requireToken, express.json({ limit: '100kb' }), inboxRouter);

  // Large enough for an import confirm of a big JSON backup; below Vercel's 4.5 MB cap.
  app.use(express.json({ limit: '4mb' }));
  app.use(cookieParser());

  // Open routes.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api/auth', authRouter);

  // Everything else under /api needs the login cookie.
  app.use('/api', requireLogin);
  app.use('/api/projects', projectsRouter);
  app.use('/api/entries', entriesRouter);
  app.use('/api/import', importRouter);
  app.use('/api/export', exportRouter);
  app.use('/api', notFound);

  // The Angular app, when it has been built. Unknown paths get index.html so
  // routes like /log or /inbox work on reload; the app itself sends you to /login.
  if (existsSync(CLIENT_DIR)) {
    app.use(express.static(CLIENT_DIR, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(resolve(CLIENT_DIR, 'index.html'));
    });
  }

  app.use(errorHandler);

  return app;
}
