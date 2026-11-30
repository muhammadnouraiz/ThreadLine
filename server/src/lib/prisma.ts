import { PrismaPg } from '@prisma/adapter-pg';
import { env } from '../config.js';
import { PrismaClient } from '../generated/prisma/client.js';

if (!env.databaseUrl) {
  console.warn('DATABASE_URL is not set; database routes will fail until it is.');
}

// One client per process. In dev, tsx watch restarts the whole process, and
// on Vercel each warm function instance reuses this module.
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.databaseUrl }),
});
