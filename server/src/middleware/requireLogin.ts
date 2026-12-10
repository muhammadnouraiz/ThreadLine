import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config.js';

export const SESSION_COOKIE = 'threadline_session';

/** True when the request carries a valid, unexpired login cookie. */
export function isLoggedIn(cookies: Record<string, string | undefined>): boolean {
  const token = cookies[SESSION_COOKIE];
  if (!token || !env.jwtSecret) return false;
  try {
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    return typeof payload === 'object' && payload.sub === 'owner';
  } catch {
    return false;
  }
}

/** Guards every /api route except health, login and the token-protected inbox. */
export const requireLogin: RequestHandler = (req, res, next) => {
  if (!env.jwtSecret || !env.appPassword) {
    res.status(503).json({ error: 'Login is not set up: APP_PASSWORD and JWT_SECRET are required on the server.' });
    return;
  }
  if (!isLoggedIn(req.cookies ?? {})) {
    res.status(401).json({ error: 'Not logged in.' });
    return;
  }
  next();
};
