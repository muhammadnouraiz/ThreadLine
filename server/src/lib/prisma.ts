import { PrismaPg } from '@prisma/adapter-pg';
import { env } from '../config.js';
import { PrismaClient } from '../generated/prisma/client.js';

if (!env.databaseUrl) {
  console.warn('DATABASE_URL is not set; database routes will fail until it is.');
}

/**
 * Neon's connection strings say sslmode=require. The pg driver already treats
 * that as verify-full (full certificate check) but warns that the meaning will
 * weaken in its next major version. Asking for verify-full explicitly keeps
 * today's strict behavior and silences the warning.
 */
function strictSsl(url: string | undefined): string | undefined {
  return url?.replace(/([?&])sslmode=(?:prefer|require|verify-ca)\b/, '$1sslmode=verify-full');
}

// One client per process. In dev, tsx watch restarts the whole process, and
// on Vercel each warm function instance reuses this module.
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: strictSsl(env.databaseUrl) }),
});
