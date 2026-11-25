import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { db } from '../db.js';
import { ah, fail, parse, z } from '../errors.js';
import { hashPassword, verifyPassword, burnDummyHash } from '../password.js';
import { COOKIE_NAME, cookieOptions, createSession, destroySession, requireAuth } from '../sessions.js';
import { findUserByName, buildProfile } from '../game/state.js';
import { config } from '../config.js';
import { BOOSTER, STARTING_RAM } from '../game/constants.js';

export const authRouter = Router();

// 10 tentatives / 15 min / IP (les connexions réussies ne comptent pas)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: config.limits.login, skipSuccessfulRequests: true,
  standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Trop de tentatives. Réessayez dans quelques minutes.' }
});
// 5 créations de compte / heure / IP
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: config.limits.register,
  standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Trop de créations de compte depuis cette adresse. Réessayez plus tard.' }
});

export const usernameSchema = z.string()
  .regex(/^[A-Za-z0-9_-]{3,20}$/, 'Identifiant : 3 à 20 caractères (lettres, chiffres, _ ou -).');
const passwordSchema = z.string()
  .min(8, 'Mot de passe : 8 caractères minimum.')
  .max(128, 'Mot de passe : 128 caractères maximum.');

const credentials = z.object({ username: usernameSchema, password: passwordSchema });
const loginBody = z.object({ username: z.string().max(40), password: z.string().max(128) });

authRouter.post('/auth/register', registerLimiter, ah(async (req, res) => {
  const { username, password } = parse(credentials, req.body);
  if (findUserByName(username)) fail(409, 'Cet identifiant existe déjà.');

  const pass_hash = await hashPassword(password);
  let userId;
  try {
    userId = db.prepare(`INSERT INTO users (username, username_lower, pass_hash, ram, booster_count, booster_ts, created_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(username, username.toLowerCase(), pass_hash, STARTING_RAM, BOOSTER.start, Date.now(), new Date().toISOString())
      .lastInsertRowid;
  } catch (e) {
    if (String(e.code).startsWith('SQLITE_CONSTRAINT')) fail(409, 'Cet identifiant existe déjà.');
    throw e;
  }
  res.cookie(COOKIE_NAME, createSession(Number(userId)), cookieOptions());
  res.status(201).json({ profile: buildProfile(Number(userId)) });
}));

authRouter.post('/auth/login', loginLimiter, ah(async (req, res) => {
  const { username, password } = parse(loginBody, req.body);
  const user = findUserByName(username);
  const ok = user ? await verifyPassword(password, user.pass_hash) : (await burnDummyHash(password), false);
  if (!ok) fail(401, 'Identifiant ou mot de passe incorrect.');

  res.cookie(COOKIE_NAME, createSession(user.id), cookieOptions()); // nouveau jeton à chaque connexion
  res.json({ profile: buildProfile(user.id) });
}));

authRouter.post('/auth/logout', ah(async (req, res) => {
  destroySession(req.cookies?.[COOKIE_NAME]);
  res.clearCookie(COOKIE_NAME, { ...cookieOptions(), maxAge: undefined });
  res.json({ ok: true });
}));

authRouter.get('/auth/me', requireAuth, (req, res) => {
  res.json({ profile: buildProfile(req.user.id) });
});
