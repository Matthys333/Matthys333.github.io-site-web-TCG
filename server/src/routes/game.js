import { Router } from 'express';
import { atomic, db } from '../db.js';
import { ah, fail, parse, z } from '../errors.js';
import { cards, cardById, hasCard } from '../catalog.js';
import { BOOSTER, DAILY, RECYCLE_VALUES } from '../game/constants.js';
import {
  addCard, boosterState, buildProfile, getCollection, getUserRow, gainRam, penaltyState, removeCard
} from '../game/state.js';
import { pullBoosterCard } from '../game/pull.js';

export const gameRouter = Router();

gameRouter.get('/profile', (req, res) => res.json({ profile: buildProfile(req.user.id) }));
gameRouter.get('/cards', (req, res) => res.json({ cards }));
gameRouter.get('/collection', (req, res) => res.json({ collection: getCollection(req.user.id) }));

// ---- Ouverture de boosters : stock, délai et tirage sont décidés ici, jamais par le client ----
const openBody = z.object({ all: z.boolean().optional() });
gameRouter.post('/boosters/open', ah((req, res) => {
  const { all } = parse(openBody, req.body);
  const result = atomic(() => {
    const now = Date.now();
    const row = getUserRow(req.user.id);
    const stock = boosterState(row, now);
    if (stock.count < 1) fail(400, 'Aucun booster disponible pour le moment.');

    const n = all ? stock.count : 1;
    const ts = stock.count >= BOOSTER.max ? now : stock.ts; // le chrono repart dès qu'on quitte le stock max
    db.prepare('UPDATE users SET booster_count = ?, booster_ts = ? WHERE id = ?').run(stock.count - n, ts, req.user.id);

    const reduction = penaltyState(row, now).reduction;
    const packs = [];
    for (let i = 0; i < n; i++) {
      const pack = Array.from({ length: BOOSTER.cardsPerBooster }, () => pullBoosterCard(reduction));
      pack.forEach(c => addCard(req.user.id, c.id));
      packs.push(pack);
    }
    return packs;
  });
  res.json({ packs: result, profile: buildProfile(req.user.id) });
}));

// ---- RAM ----
gameRouter.post('/ram/daily', ah((req, res) => {
  atomic(() => {
    const now = Date.now();
    const row = getUserRow(req.user.id);
    if (now - row.last_daily < DAILY.cooldownMs) fail(400, 'Allocation quotidienne déjà récupérée.');
    gainRam(req.user.id, DAILY.reward);
    db.prepare('UPDATE users SET last_daily = ? WHERE id = ?').run(now, req.user.id);
  });
  res.json({ reward: DAILY.reward, profile: buildProfile(req.user.id) });
}));

const recycleBody = z.object({
  cardId: z.string().min(1).max(100),
  quantity: z.number().int().min(1).max(1000).default(1)
});
gameRouter.post('/ram/recycle', ah((req, res) => {
  const { cardId, quantity } = parse(recycleBody, req.body);
  if (!hasCard(cardId)) fail(404, 'Carte inconnue.');
  const gained = RECYCLE_VALUES[cardById.get(cardId).rarete] * quantity;
  atomic(() => {
    removeCard(req.user.id, cardId, quantity, 'Exemplaires insuffisants pour le recyclage.');
    gainRam(req.user.id, gained);
  });
  res.json({ gained, collection: getCollection(req.user.id), profile: buildProfile(req.user.id) });
}));

