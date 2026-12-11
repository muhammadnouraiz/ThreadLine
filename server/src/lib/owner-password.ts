import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { env } from '../config.js';
import { HttpError } from '../middleware/errorHandler.js';
import { prisma } from './prisma.js';

const MAX_FAILURES = 5;
const LOCK_MINUTES = 10;

/** Body of a delete request: the app password, typed again to confirm. */
export const passwordBody = z.object({ password: z.string().min(1, 'Enter your password to confirm').max(500) });

/** Constant-time comparison; hashing first makes both sides the same length. */
export function samePassword(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Deletes must be confirmed with the app password. Wrong guesses count towards
 * the same lockout as the login page (5 wrong = locked for 10 minutes).
 * Uses 403, not 401, so a typo does not log the user out.
 */
export async function requireOwnerPassword(body: unknown): Promise<void> {
  if (!env.appPassword) throw new HttpError(503, 'APP_PASSWORD is not set on the server.');
  const { password } = passwordBody.parse(body ?? {});

  const guard = await prisma.loginGuard.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  if (guard.lockedUntil && guard.lockedUntil > new Date()) {
    const minutes = Math.ceil((guard.lockedUntil.getTime() - Date.now()) / 60_000);
    throw new HttpError(429, `Too many wrong passwords. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`);
  }

  if (!samePassword(password, env.appPassword)) {
    const failed = guard.failedCount + 1;
    const lock = failed >= MAX_FAILURES;
    await prisma.loginGuard.update({
      where: { id: 1 },
      data: lock ? { failedCount: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } : { failedCount: failed },
    });
    throw new HttpError(
      lock ? 429 : 403,
      lock ? `Too many wrong passwords. Deleting is locked for ${LOCK_MINUTES} minutes.` : 'Wrong password.',
    );
  }
  if (guard.failedCount) await prisma.loginGuard.update({ where: { id: 1 }, data: { failedCount: 0 } });
}
