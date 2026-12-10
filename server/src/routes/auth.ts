import { createHash, timingSafeEqual } from 'node:crypto';
import { Router, type CookieOptions, type Request } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config.js';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/errorHandler.js';
import { SESSION_COOKIE, isLoggedIn } from '../middleware/requireLogin.js';

export const authRouter = Router();

const MAX_FAILURES = 5;
const LOCK_MINUTES = 10;
const SESSION_DAYS = 30;

const loginBody = z.object({ password: z.string().min(1, 'Enter the password').max(500) });

/** Constant-time comparison; hashing first makes both sides the same length. */
function samePassword(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

function cookieOptions(req: Request): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'strict',
    // HTTPS in production (Vercel); plain http on localhost would drop a secure cookie.
    secure: req.secure,
    path: '/',
  };
}

authRouter.post('/login', async (req, res) => {
  if (!env.appPassword || !env.jwtSecret) {
    throw new HttpError(503, 'Login is not set up: APP_PASSWORD and JWT_SECRET are required on the server.');
  }
  const { password } = loginBody.parse(req.body);

  const guard = await prisma.loginGuard.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  if (guard.lockedUntil && guard.lockedUntil > new Date()) {
    const minutes = Math.ceil((guard.lockedUntil.getTime() - Date.now()) / 60_000);
    throw new HttpError(429, `Too many wrong attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`);
  }

  if (!samePassword(password, env.appPassword)) {
    const failed = guard.failedCount + 1;
    const lock = failed >= MAX_FAILURES;
    await prisma.loginGuard.update({
      where: { id: 1 },
      data: lock
        ? { failedCount: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) }
        : { failedCount: failed },
    });
    throw new HttpError(
      lock ? 429 : 401,
      lock ? `Too many wrong attempts. Login is locked for ${LOCK_MINUTES} minutes.` : 'Wrong password.',
    );
  }

  await prisma.loginGuard.update({ where: { id: 1 }, data: { failedCount: 0, lockedUntil: null } });
  const token = jwt.sign({ sub: 'owner' }, env.jwtSecret, { algorithm: 'HS256', expiresIn: `${SESSION_DAYS}d` });
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(req), maxAge: SESSION_DAYS * 86_400_000 });
  res.json({ loggedIn: true });
});

authRouter.post('/logout', (req, res) => {
  res.clearCookie(SESSION_COOKIE, cookieOptions(req));
  res.json({ loggedIn: false });
});

authRouter.get('/me', (req, res) => {
  res.json({ loggedIn: isLoggedIn(req.cookies ?? {}) });
});
