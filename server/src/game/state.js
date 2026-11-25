import { db } from '../db.js';
import { fail } from '../errors.js';
import { BOOSTER, DAILY, QUIZ } from './constants.js';

export const getUserRow = id => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
export const findUserByName = name =>
  db.prepare('SELECT * FROM users WHERE username_lower = ?').get(String(name).toLowerCase());

// ---------- Collection ----------
export function addCard(userId, cardId, qty = 1) {
  db.prepare(`INSERT INTO collection (user_id, card_id, qty) VALUES (?, ?, ?)
              ON CONFLICT(user_id, card_id) DO UPDATE SET qty = qty + excluded.qty`).run(userId, cardId, qty);
}

/** Retire `qty` exemplaires, ou échoue si le joueur n'en possède pas assez. */
export function removeCard(userId, cardId, qty = 1, message = 'Vous ne possédez pas cette carte.') {
  const row = db.prepare('SELECT qty FROM collection WHERE user_id = ? AND card_id = ?').get(userId, cardId);
  if (!row || row.qty < qty) fail(400, message);
  if (row.qty === qty) db.prepare('DELETE FROM collection WHERE user_id = ? AND card_id = ?').run(userId, cardId);
  else db.prepare('UPDATE collection SET qty = qty - ? WHERE user_id = ? AND card_id = ?').run(qty, userId, cardId);
}

export const ownedQty = (userId, cardId) =>
  db.prepare('SELECT qty FROM collection WHERE user_id = ? AND card_id = ?').get(userId, cardId)?.qty ?? 0;

export function getCollection(userId) {
  const out = {};
  for (const r of db.prepare('SELECT card_id, qty FROM collection WHERE user_id = ?').all(userId)) out[r.card_id] = r.qty;
  return out;
}

// ---------- RAM ----------
export function spendRam(userId, amount, message = 'RAM insuffisants.') {
  const res = db.prepare('UPDATE users SET ram = ram - ? WHERE id = ? AND ram >= ?').run(amount, userId, amount);
  if (res.changes !== 1) fail(400, message);
}
export const gainRam = (userId, amount) => db.prepare('UPDATE users SET ram = ram + ? WHERE id = ?').run(amount, userId);

// ---------- Boosters (stock calculé côté serveur) ----------
export function boosterState(row, now = Date.now()) {
  let count = row.booster_count;
  let ts = row.booster_ts;
  if (count >= BOOSTER.max) return { count: BOOSTER.max, ts: now, nextAt: null };
  if (ts > now) ts = now;
  const gained = Math.floor((now - ts) / BOOSTER.cooldownMs);
  if (gained > 0) {
    count = Math.min(BOOSTER.max, count + gained);
    ts = count >= BOOSTER.max ? now : ts + gained * BOOSTER.cooldownMs;
  }
  return { count, ts, nextAt: count >= BOOSTER.max ? null : ts + BOOSTER.cooldownMs };
}

// ---------- Malus de drop ----------
export function penaltyState(row, now = Date.now()) {
  const active = row.penalty_until > now;
  return {
    active,
    remainingMs: active ? row.penalty_until - now : 0,
    reduction: active ? row.penalty_reduction : 0
  };
}
export function applyPenalty(userId, reduction, now = Date.now()) {
  db.prepare('UPDATE users SET penalty_until = ?, penalty_reduction = ? WHERE id = ?')
    .run(now + QUIZ.penaltyMs, reduction, userId);
}

/** Profil renvoyé au client après (presque) chaque action. */
export function buildProfile(userId, now = Date.now()) {
  const row = getUserRow(userId);
  const b = boosterState(row, now);
  return {
    username: row.username,
    ram: row.ram,
    boosters: { count: b.count, max: BOOSTER.max, nextAt: b.nextAt },
    penalty: penaltyState(row, now),
    bestQuizStreak: row.best_quiz_streak,
    dailyReadyAt: row.last_daily + DAILY.cooldownMs
  };
}
