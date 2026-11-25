import { Router } from 'express';
import { db } from '../db.js';
import { cardById } from '../catalog.js';
import { RANKING_POINTS } from '../game/constants.js';

export const rankingRouter = Router();

rankingRouter.get('/ranking', (req, res) => {
  const users = db.prepare('SELECT id, username, ram, best_quiz_streak FROM users').all();
  const byUser = new Map(users.map(u => [u.id, { username: u.username, ram: u.ram, totalCards: 0, uniqueCards: 0,
    rarityScore: 0, deckPowerScore: 0, bestQuizStreak: u.best_quiz_streak }]));

  for (const r of db.prepare('SELECT user_id, card_id, qty FROM collection').all()) {
    const e = byUser.get(r.user_id);
    const card = cardById.get(r.card_id);
    if (!e || !card) continue;
    e.totalCards += r.qty;
    e.uniqueCards += 1;
    e.rarityScore += (RANKING_POINTS[card.rarete] ?? 1) * r.qty;
    e.deckPowerScore += (card.stats.cafe + card.stats.ram) * r.qty;
  }

  const entries = [...byUser.values()];
  const top = cmp => [...entries].sort(cmp).slice(0, 100);
  res.json({
    rankings: {
      ram: top((a, b) => b.ram - a.ram || b.rarityScore - a.rarityScore),
      rarity: top((a, b) => b.rarityScore - a.rarityScore || b.totalCards - a.totalCards),
      power: top((a, b) => b.deckPowerScore - a.deckPowerScore || b.rarityScore - a.rarityScore),
      quiz: top((a, b) => b.bestQuizStreak - a.bestQuizStreak || b.ram - a.ram)
    }
  });
});
