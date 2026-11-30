import { config as loadEnv } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The single .env file lives at the repo root, shared by every workspace.
// On Vercel there is no .env file; variables come from the project settings.
const here = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(here, '../../.env'), quiet: true });

export const env = {
  port: Number(process.env.PORT ?? 3000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  /** Pooled connection used by the running app. */
  databaseUrl: process.env.DATABASE_URL,
};
