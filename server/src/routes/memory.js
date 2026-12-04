import { Router } from 'express';
import { db, atomic } from '../db.js';
import { ah, fail, parse, z } from '../errors.js';
import { cardById, cards } from '../catalog.js';
import { MEMORY } from '../game/constants.js';
import { buildProfile, getCollection, getUserRow } from '../game/state.js';
import { shuffle } from '../random.js';

export const memoryRouter = Router();

const today = () => new Date().toISOString().slice(0, 10);

/** Valeur en RAM de la paire d'une carte : champ `memoryRam` de cards.json, sinon la valeur par défaut. */
export const pairValue = card => card.memoryRam ?? MEMORY.defaultPairRam;

/** Cartes Vulgaris différentes possédées par le joueur : chacune forme UNE paire dans la partie. */
function ownedVulgaris(userId) {
  const col = getCollection(userId);
  return cards.filter(c => c.rarete === 'vulgaris' && col[c.id] > 0);
}

function dailyRemaining(row) {
  if (MEMORY.dailyRamCap == null) return null;
  const used = row.memory_day === today() ? row.memory_day_ram : 0;
  return Math.max(0, MEMORY.dailyRamCap - used);
}

function preview(userId) {
  const pool = ownedVulgaris(userId);
  const remaining = dailyRemaining(getUserRow(userId));
  // Gain maximum d'une partie = somme des valeurs de toutes les paires du jeu du joueur
  const maxRam = pool.reduce((n, c) => n + pairValue(c), 0);
  let reason = null;
  if (pool.length < MEMORY.minPairs) {
    reason = `Il faut posséder au moins ${MEMORY.minPairs} cartes Vulgaris différentes (tu en as ${pool.length}).`;
  } else if (remaining === 0) {
    reason = 'Plafond quotidien de RAM du Memory atteint : reviens demain.';
  }
  return { pairs: pool.length, maxRam, minPairs: MEMORY.minPairs, dailyRemaining: remaining, canPlay: !reason, reason };
}

/** Crédite (gain > 0) ou débite (gain < 0) la RAM et le compteur journalier. */
function adjustRam(userId, row, delta) {
  const used = row.memory_day === today() ? row.memory_day_ram : 0;
  db.prepare('UPDATE users SET ram = ram + ?, memory_day = ?, memory_day_ram = ? WHERE id = ?')
    .run(delta, today(), Math.max(0, used + delta), userId);
}

/** Termine la partie : enregistre le meilleur gain net et supprime la session. */
function closeSession(userId, earned) {
  db.prepare('UPDATE users SET best_memory_gain = MAX(best_memory_gain, ?) WHERE id = ?').run(earned, userId);
  db.prepare('DELETE FROM memory_sessions WHERE user_id = ?').run(userId);
}

const getSession = userId => db.prepare('SELECT * FROM memory_sessions WHERE user_id = ?').get(userId);

memoryRouter.get('/memory', (req, res) => {
  res.json({ ...preview(req.user.id), active: !!getSession(req.user.id) });
});

memoryRouter.post('/memory/start', ah((req, res) => {
  const out = atomic(() => {
    const p = preview(req.user.id);
    if (!p.canPlay) fail(400, p.reason);
    // Chaque carte Vulgaris possédée est doublée, uniquement pour cette partie
    const tiles = shuffle(ownedVulgaris(req.user.id).flatMap(c => [c.id, c.id]));
    db.prepare('DELETE FROM memory_sessions WHERE user_id = ?').run(req.user.id);
    db.prepare('INSERT INTO memory_sessions (user_id, tiles, max_ram, started_at) VALUES (?, ?, ?, ?)')
      .run(req.user.id, JSON.stringify(tiles), p.maxRam, Date.now());
    // On n'envoie que le NOMBRE de cases : leur contenu n'est révélé qu'au retournement.
    return { tiles: tiles.length, pairs: p.pairs, maxRam: p.maxRam, dailyRemaining: p.dailyRemaining };
  });
  res.json({ ...out, profile: buildProfile(req.user.id) });
}));

const flipBody = z.object({ index: z.number().int().min(0).max(999) });

memoryRouter.post('/memory/flip', ah((req, res) => {
  const { index } = parse(flipBody, req.body);

  const out = atomic(() => {
    const uid = req.user.id;
    const s = getSession(uid);
    if (!s) fail(400, 'Aucune partie en cours.');
    const tiles = JSON.parse(s.tiles);
    const matched = JSON.parse(s.matched);
    if (index >= tiles.length) fail(400, 'Case inconnue.');
    if (matched.includes(index) || index === s.pending) fail(400, 'Cette carte est déjà retournée.');

    // 1re carte du tour : on la révèle et on attend la seconde
    if (s.pending == null) {
      db.prepare('UPDATE memory_sessions SET pending = ? WHERE user_id = ?').run(index, uid);
      return { result: 'first', index, cardId: tiles[index] };
    }

    const firstIdx = s.pending;
    const firstCard = cardById.get(tiles[firstIdx]);
    const row = getUserRow(uid);

    // ----- Paire trouvée : on gagne la valeur de la paire (dans la limite du plafond quotidien) -----
    if (tiles[firstIdx] === tiles[index]) {
      const value = pairValue(firstCard);
      const remaining = dailyRemaining(row);
      const gain = remaining == null ? value : Math.min(value, remaining);
      if (gain > 0) adjustRam(uid, row, gain);

      const nowMatched = [...matched, firstIdx, index];
      const earned = s.earned + gain;
      const finished = nowMatched.length === tiles.length;
      db.prepare('UPDATE memory_sessions SET matched = ?, pending = NULL, earned = ? WHERE user_id = ?')
        .run(JSON.stringify(nowMatched), earned, uid);
      if (finished) closeSession(uid, earned);
      return { result: 'match', indices: [firstIdx, index], cardId: tiles[index], value, gain, earned, errors: s.errors, finished };
    }

    // ----- Erreur : on perd l'équivalent du prix de la paire cherchée (celle de la 1re carte retournée) -----
    // Plancher : jamais plus que la cagnotte de la partie, ni que la RAM réellement possédée.
    const penalty = pairValue(firstCard);
    const loss = Math.min(penalty, s.earned, row.ram);
    if (loss > 0) adjustRam(uid, row, -loss);
    const earned = s.earned - loss;
    db.prepare('UPDATE memory_sessions SET pending = NULL, earned = ?, errors = errors + 1 WHERE user_id = ?')
      .run(earned, uid);
    return {
      result: 'miss',
      first: { index: firstIdx, cardId: tiles[firstIdx] },
      second: { index, cardId: tiles[index] },
      penalty, loss, earned, errors: s.errors + 1, finished: false
    };
  });

  res.json({ ...out, profile: buildProfile(req.user.id) });
}));

memoryRouter.post('/memory/quit', ah((req, res) => {
  const earned = atomic(() => {
    const s = getSession(req.user.id);
    if (!s) return 0;
    closeSession(req.user.id, s.earned); // la RAM déjà gagnée reste acquise
    return s.earned;
  });
  res.json({ earned, profile: buildProfile(req.user.id) });
}));
