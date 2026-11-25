import { Router } from 'express';
import { atomic } from '../db.js';
import { ah, fail, parse, z } from '../errors.js';
import { cards, cardById, cardsOfTiers } from '../catalog.js';
import { DAY, PACKS, SHOP_PRICES, SHOWCASE_SIZE } from '../game/constants.js';
import { addCard, buildProfile, getCollection, spendRam } from '../game/state.js';
import { pullPackCard } from '../game/pull.js';

export const shopRouter = Router();

// PRNG déterministe : tout le monde voit la même vitrine, elle change chaque jour (UTC).
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function todaysShowcase(now = Date.now()) {
  const day = Math.floor(now / DAY);
  const pool = cardsOfTiers(Object.keys(SHOP_PRICES)).sort((a, b) => a.id.localeCompare(b.id));
  const rnd = mulberry32(day * 2654435761);
  const a = [...pool];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return { cards: a.slice(0, SHOWCASE_SIZE), refreshAt: (day + 1) * DAY };
}

shopRouter.get('/shop', (req, res) => {
  const { cards: showcase, refreshAt } = todaysShowcase();
  res.json({
    refreshAt,
    showcase: showcase.map(c => ({ card: c, price: SHOP_PRICES[c.rarete] })),
    packs: Object.entries(PACKS).map(([tier, p]) => ({
      tier, label: p.label, cost: p.cost, cards: p.cards,
      odds: p.odds.map(o => ({ p: o.p, tiers: o.tiers }))
    })),
    collection: getCollection(req.user.id)
  });
});

const packBody = z.object({ tier: z.enum(Object.keys(PACKS)) });
shopRouter.post('/shop/pack', ah((req, res) => {
  const { tier } = parse(packBody, req.body);
  const pack = PACKS[tier]; // le prix vient du serveur, jamais du client
  const drawn = atomic(() => {
    spendRam(req.user.id, pack.cost, 'Crédits RAM insuffisants.');
    const out = Array.from({ length: pack.cards }, () => pullPackCard(pack));
    out.forEach(c => addCard(req.user.id, c.id));
    return out;
  });
  res.json({ cards: drawn, collection: getCollection(req.user.id), profile: buildProfile(req.user.id) });
}));

const cardBody = z.object({ cardId: z.string().min(1).max(100) });
shopRouter.post('/shop/card', ah((req, res) => {
  const { cardId } = parse(cardBody, req.body);
  const inShowcase = todaysShowcase().cards.find(c => c.id === cardId);
  if (!inShowcase) fail(400, "Cette carte n'est pas dans la vitrine du jour.");
  atomic(() => {
    spendRam(req.user.id, SHOP_PRICES[inShowcase.rarete], 'Crédits RAM insuffisants.');
    addCard(req.user.id, cardId);
  });
  res.json({ cards: [cardById.get(cardId)], collection: getCollection(req.user.id), profile: buildProfile(req.user.id) });
}));
