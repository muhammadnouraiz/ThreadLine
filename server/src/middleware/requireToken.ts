import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config.js';

/** SHA-256 both sides so the comparison is constant-time whatever the lengths. */
function sameSecret(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Guards POST /api/inbox: the request must carry
 * "Authorization: Bearer <THREADLINE_TOKEN>". The token is never logged.
 */
export const requireToken: RequestHandler = (req, res, next) => {
  if (!env.inboxToken) {
    res.status(503).json({ error: 'The inbox is not set up: THREADLINE_TOKEN is missing on the server.' });
    return;
  }

  const match = /^Bearer\s+(.+)$/i.exec(req.get('authorization') ?? '');
  if (!match || !sameSecret(match[1].trim(), env.inboxToken)) {
    res.status(401).json({ error: 'Missing or wrong token.' });
    return;
  }

  next();
};
