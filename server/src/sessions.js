import crypto from 'node:crypto';
import { db } from './db.js';
import { config } from './config.js';
import { HttpError } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const COOKIE_NAME = config.cookieSecure ? '__Host-sid' : 'sid';
const hashToken = t => crypto.createHash('sha256').update(t).digest('hex');

export const cookieOptions = () => ({
  httpOnly: true,
  secure: config.cookieSecure,
  sameSite: 'lax',
  path: '/',
  maxAge: config.sessionDays * DAY_MS
});

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(hashToken(token), userId, now, now + config.sessionDays * DAY_MS);
  // On garde au plus N sessions par compte
  db.prepare(`DELETE FROM sessions WHERE user_id = ? AND id NOT IN
              (SELECT id FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?)`)
    .run(userId, userId, config.maxSessionsPerUser);
  return token;
}

export const destroySession = token => token && db.prepare('DELETE FROM sessions WHERE id = ?').run(hashToken(token));
export const purgeExpiredSessions = () => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());

/** Middleware : exige une session valide et expose req.user. */
export function requireAuth(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (typeof token !== 'string' || token.length < 20) return next(new HttpError(401, 'Non authentifié.'));

  const row = db.prepare(`SELECT s.id AS sid, s.expires_at, u.id, u.username
                          FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`).get(hashToken(token));
  const now = Date.now();
  if (!row || row.expires_at < now) {
    res.clearCookie(COOKIE_NAME, { ...cookieOptions(), maxAge: undefined });
    return next(new HttpError(401, 'Session expirée.'));
  }
  // Session glissante : renouvelée quand la moitié de sa durée est écoulée
  if (row.expires_at - now < (config.sessionDays * DAY_MS) / 2) {
    db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').run(now + config.sessionDays * DAY_MS, row.sid);
    res.cookie(COOKIE_NAME, token, cookieOptions());
  }
  req.user = { id: row.id, username: row.username };
  next();
}
