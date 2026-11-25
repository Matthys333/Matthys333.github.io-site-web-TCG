import fs from 'node:fs';
import { Router } from 'express';
import { db, atomic } from '../db.js';
import { ah, fail, parse, z } from '../errors.js';
import { config } from '../config.js';
import { QUIZ } from '../game/constants.js';
import { applyPenalty, buildProfile, getUserRow } from '../game/state.js';
import { pick, shuffle } from '../random.js';

export const quizRouter = Router();

const bank = JSON.parse(fs.readFileSync(config.quizFile, 'utf-8'));
const byId = new Map([...bank.standard, ...bank.hardcore].map(q => [q.id, q]));

const today = () => new Date().toISOString().slice(0, 10);
const getSession = userId => db.prepare('SELECT * FROM quiz_sessions WHERE user_id = ?').get(userId);

/** Choisit la prochaine question et la mémorise côté serveur (avec l'ordre mélangé des options). */
function drawQuestion(session) {
  const hardcore = session.answered >= QUIZ.hardcoreAfter;
  let asked = JSON.parse(session.asked);
  const primary = hardcore ? bank.hardcore : bank.standard;
  const fallback = hardcore ? bank.standard : bank.hardcore;

  let available = primary.filter(q => !asked.includes(q.id));
  if (!available.length) available = fallback.filter(q => !asked.includes(q.id));
  if (!available.length) { asked = []; available = primary; }

  const q = pick(available);
  const order = shuffle(q.options.map((_, i) => i));
  const now = Date.now();
  db.prepare('UPDATE quiz_sessions SET asked = ?, pending_id = ?, pending_order = ?, pending_at = ? WHERE user_id = ?')
    .run(JSON.stringify([...asked, q.id]), q.id, JSON.stringify(order), now, session.user_id);

  // La bonne réponse n'est JAMAIS envoyée au client.
  return {
    id: q.id,
    q: q.q,
    hardcore: q.id.startsWith('hrd_'),
    options: order.map(i => q.options[i]),
    deadline: now + QUIZ.questionTimeLimitMs
  };
}

function endSession(userId) {
  const s = getSession(userId);
  if (!s) return 0;
  db.prepare('UPDATE users SET best_quiz_streak = MAX(best_quiz_streak, ?) WHERE id = ?').run(s.answered, userId);
  db.prepare('DELETE FROM quiz_sessions WHERE user_id = ?').run(userId);
  return s.answered;
}

quizRouter.post('/quiz/start', ah((req, res) => {
  const question = atomic(() => {
    endSession(req.user.id);
    db.prepare('INSERT INTO quiz_sessions (user_id, started_at) VALUES (?, ?)').run(req.user.id, Date.now());
    return drawQuestion(getSession(req.user.id));
  });
  res.json({ question, streak: 0, profile: buildProfile(req.user.id) });
}));

const answerBody = z.object({ optionIndex: z.number().int().min(0).max(5) });
quizRouter.post('/quiz/answer', ah((req, res) => {
  const { optionIndex } = parse(answerBody, req.body);

  const out = atomic(() => {
    const now = Date.now();
    const s = getSession(req.user.id);
    if (!s || !s.pending_id) fail(400, 'Aucune question en cours.');

    const q = byId.get(s.pending_id);
    const order = JSON.parse(s.pending_order);
    // Un jeton de réponse ne vaut qu'une fois : on invalide la question avant de corriger.
    db.prepare('UPDATE quiz_sessions SET pending_id = NULL, pending_order = NULL WHERE user_id = ?').run(req.user.id);

    const late = now - s.pending_at > QUIZ.questionTimeLimitMs + 2000;
    const correct = !late && order[optionIndex] === q.answer;

    if (!correct) {
      const streak = endSession(req.user.id);
      applyPenalty(req.user.id, QUIZ.wrongPenalty, now);
      return { correct: false, late, streak, finished: true };
    }

    const answered = s.answered + 1;
    db.prepare('UPDATE quiz_sessions SET answered = ? WHERE user_id = ?').run(answered, req.user.id);
    db.prepare('UPDATE users SET best_quiz_streak = MAX(best_quiz_streak, ?) WHERE id = ?').run(answered, req.user.id);

    // Plafond quotidien de RAM gagnée au quiz : évite l'exploitation en boucle d'une banque de questions finie.
    const u = getUserRow(req.user.id);
    const used = u.quiz_day === today() ? u.quiz_day_ram : 0;
    const wanted = answered >= QUIZ.streakBonusAt ? QUIZ.bonusReward : QUIZ.reward;
    const reward = Math.max(0, Math.min(wanted, QUIZ.dailyRamCap - used));
    db.prepare('UPDATE users SET ram = ram + ?, quiz_day = ?, quiz_day_ram = ? WHERE id = ?')
      .run(reward, today(), used + reward, req.user.id);

    const question = drawQuestion(getSession(req.user.id));
    return { correct: true, reward, capped: reward < wanted, streak: answered, question };
  });
  res.json({ ...out, profile: buildProfile(req.user.id) });
}));

quizRouter.post('/quiz/quit', ah((req, res) => {
  const streak = atomic(() => endSession(req.user.id));
  res.json({ streak, profile: buildProfile(req.user.id) });
}));

// Détection de changement d'onglet : signalée par le navigateur, donc simple dissuasion (le vrai
// garde-fou est le délai par question et le plafond quotidien, appliqués par le serveur).
quizRouter.post('/quiz/cheat', ah((req, res) => {
  atomic(() => {
    if (!getSession(req.user.id)) return;
    endSession(req.user.id);
    applyPenalty(req.user.id, QUIZ.cheatPenalty);
  });
  res.json({ profile: buildProfile(req.user.id) });
}));
