import { Router } from 'express';
import { db, atomic } from '../db.js';
import { ah, fail, parse, z } from '../errors.js';
import { hasCard } from '../catalog.js';
import { MARKET } from '../game/constants.js';
import { addCard, buildProfile, gainRam, removeCard, spendRam } from '../game/state.js';
import { listListings, settleExpired, settleExpiredAtomic } from '../game/market.js';
import { randomId } from '../random.js';

export const marketRouter = Router();

marketRouter.get('/market', ah((req, res) => {
  settleExpiredAtomic();
  res.json({ listings: listListings() });
}));

const createBody = z.object({
  cardId: z.string().min(1).max(100),
  type: z.enum(['fixed', 'auction']),
  price: z.number().int().min(1, 'Prix invalide.').max(MARKET.maxPrice, 'Prix trop élevé.'),
  durationMinutes: z.number().int().min(1).max(MARKET.maxMinutes).default(MARKET.defaultMinutes)
});
marketRouter.post('/market/create', ah((req, res) => {
  const { cardId, type, price, durationMinutes } = parse(createBody, req.body);
  if (!hasCard(cardId)) fail(404, 'Carte inconnue.');
  atomic(() => {
    const n = db.prepare('SELECT COUNT(*) AS n FROM market WHERE seller_id = ?').get(req.user.id).n;
    if (n >= MARKET.maxListingsPerUser) fail(400, `Maximum ${MARKET.maxListingsPerUser} annonces actives.`);
    removeCard(req.user.id, cardId); // la carte est mise sous séquestre
    const now = Date.now();
    db.prepare(`INSERT INTO market (id, seller_id, card_id, type, starting_price, current_price, created_at, end_time)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(randomId('mkt'), req.user.id, cardId, type, price, price, now, now + durationMinutes * 60_000);
  });
  res.status(201).json({ profile: buildProfile(req.user.id) });
}));

const listingBody = z.object({ listingId: z.string().min(1).max(60) });

marketRouter.post('/market/buy', ah((req, res) => {
  const { listingId } = parse(listingBody, req.body);
  atomic(() => {
    settleExpired();
    const l = db.prepare('SELECT * FROM market WHERE id = ?').get(listingId);
    if (!l) fail(404, 'Annonce expirée ou déjà vendue.');
    if (l.type !== 'fixed') fail(400, 'Cette annonce est une enchère.');
    if (l.seller_id === req.user.id) fail(400, 'Vous ne pouvez pas acheter votre propre carte.');
    spendRam(req.user.id, l.current_price);
    gainRam(l.seller_id, l.current_price);
    addCard(req.user.id, l.card_id);
    db.prepare('DELETE FROM market WHERE id = ?').run(l.id);
  });
  res.json({ profile: buildProfile(req.user.id) });
}));

const bidBody = listingBody.extend({ amount: z.number().int().min(1).max(MARKET.maxPrice) });
marketRouter.post('/market/bid', ah((req, res) => {
  const { listingId, amount } = parse(bidBody, req.body);
  atomic(() => {
    settleExpired();
    const l = db.prepare('SELECT * FROM market WHERE id = ?').get(listingId);
    if (!l) fail(404, 'Enchère terminée ou introuvable.');
    if (l.type !== 'auction') fail(400, 'Cette annonce est à prix fixe.');
    if (l.seller_id === req.user.id) fail(400, 'Vous ne pouvez pas enchérir sur votre propre carte.');
    const min = l.highest_bidder_id ? l.current_price + 1 : l.starting_price;
    if (amount < min) fail(400, `L'enchère minimale est de ${min} RAM.`);
    if (l.highest_bidder_id) gainRam(l.highest_bidder_id, l.current_price); // remboursement de l'ancien meilleur
    spendRam(req.user.id, amount);
    db.prepare('UPDATE market SET current_price = ?, highest_bidder_id = ? WHERE id = ?').run(amount, req.user.id, l.id);
  });
  res.json({ profile: buildProfile(req.user.id) });
}));

marketRouter.post('/market/cancel', ah((req, res) => {
  const { listingId } = parse(listingBody, req.body);
  atomic(() => {
    const l = db.prepare('SELECT * FROM market WHERE id = ? AND seller_id = ?').get(listingId, req.user.id);
    if (!l) fail(404, 'Annonce introuvable.');
    if (l.highest_bidder_id) fail(400, 'Une enchère est déjà en cours : impossible de retirer cette annonce.');
    addCard(req.user.id, l.card_id);
    db.prepare('DELETE FROM market WHERE id = ?').run(l.id);
  });
  res.json({ profile: buildProfile(req.user.id) });
}));
