import { Router } from 'express';
import { db, atomic } from '../db.js';
import { ah, fail, parse, z } from '../errors.js';
import { hasCard } from '../catalog.js';
import { TRADES } from '../game/constants.js';
import { addCard, buildProfile, ownedQty, removeCard } from '../game/state.js';
import { randomId } from '../random.js';

export const tradesRouter = Router();

tradesRouter.get('/trades', (req, res) => {
  const trades = db.prepare(`
    SELECT t.id, u.username, t.offered_card AS offeredCardId, t.wanted_card AS wantedCardId, t.created_at AS createdAt
    FROM trades t JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC LIMIT 500`).all();
  res.json({ trades });
});

const createBody = z.object({
  offeredCardId: z.string().min(1).max(100),
  wantedCardId: z.string().min(1).max(100)
});
tradesRouter.post('/trades/create', ah((req, res) => {
  const { offeredCardId, wantedCardId } = parse(createBody, req.body);
  if (!hasCard(offeredCardId) || !hasCard(wantedCardId)) fail(404, 'Carte inconnue.');
  if (offeredCardId === wantedCardId) fail(400, 'Les deux cartes doivent être différentes.');
  atomic(() => {
    if (ownedQty(req.user.id, offeredCardId) < 1) fail(400, 'Vous ne possédez pas cette carte à échanger.');
    const n = db.prepare('SELECT COUNT(*) AS n FROM trades WHERE user_id = ?').get(req.user.id).n;
    if (n >= TRADES.maxPerUser) fail(400, `Maximum ${TRADES.maxPerUser} offres ouvertes.`);
    db.prepare('INSERT INTO trades (id, user_id, offered_card, wanted_card, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(randomId('trade'), req.user.id, offeredCardId, wantedCardId, Date.now());
  });
  res.status(201).json({ ok: true });
}));

const tradeBody = z.object({ tradeId: z.string().min(1).max(60) });

tradesRouter.post('/trades/accept', ah((req, res) => {
  const { tradeId } = parse(tradeBody, req.body);
  atomic(() => {
    const t = db.prepare('SELECT * FROM trades WHERE id = ?').get(tradeId);
    if (!t) fail(404, 'Offre introuvable.');
    if (t.user_id === req.user.id) fail(400, 'Vous ne pouvez pas accepter votre propre offre.');
    if (ownedQty(req.user.id, t.wanted_card) < 1) fail(400, 'Vous ne possédez pas la carte demandée par cette offre.');
    if (ownedQty(t.user_id, t.offered_card) < 1) fail(400, "Le créateur de l'offre ne possède plus la carte.");
    removeCard(t.user_id, t.offered_card);
    addCard(t.user_id, t.wanted_card);
    removeCard(req.user.id, t.wanted_card);
    addCard(req.user.id, t.offered_card);
    db.prepare('DELETE FROM trades WHERE id = ?').run(t.id);
  });
  res.json({ profile: buildProfile(req.user.id) });
}));

tradesRouter.post('/trades/cancel', ah((req, res) => {
  const { tradeId } = parse(tradeBody, req.body);
  const r = db.prepare('DELETE FROM trades WHERE id = ? AND user_id = ?').run(tradeId, req.user.id);
  if (r.changes !== 1) fail(403, 'Action non autorisée.');
  res.json({ ok: true });
}));
