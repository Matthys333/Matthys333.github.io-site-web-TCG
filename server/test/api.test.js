import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcg-'));
process.env.DB_PATH = path.join(tmp, 'test.db');
process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_REGISTER = '1000';
process.env.RATE_LIMIT_API = '100000';

const { createApp } = await import('../src/app.js');
const { db } = await import('../src/db.js');
const { cards } = await import('../src/catalog.js');
const { MEMORY } = await import('../src/game/constants.js');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); db.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

/** Petit client HTTP avec jar de cookies. */
function client() {
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: base, ...(cookie && { Cookie: cookie }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let data = null; try { data = await res.json(); } catch { /* corps vide */ }
    return { status: res.status, data, headers: res.headers };
  };
  return { get: (u) => call('GET', u), post: (u, b = {}, h) => call('POST', u, b, h), call };
}
const signup = async (name) => { const c = client(); const r = await c.post('/api/auth/register', { username: name, password: 'motdepasse-solide' }); assert.equal(r.status, 201); return c; };
const userId = name => db.prepare('SELECT id FROM users WHERE username_lower = ?').get(name.toLowerCase()).id;

test('routes protégées : 401 sans session', async () => {
  assert.equal((await client().get('/api/profile')).status, 401);
  assert.equal((await client().get('/api/cards')).status, 401);
});

test("inscription : validation (XSS, longueur) et pas de hash/mot de passe renvoyé", async () => {
  const c = client();
  assert.equal((await c.post('/api/auth/register', { username: '<img src=x onerror=alert(1)>', password: 'motdepasse-solide' })).status, 400);
  assert.equal((await c.post('/api/auth/register', { username: 'ab', password: 'motdepasse-solide' })).status, 400);
  assert.equal((await c.post('/api/auth/register', { username: 'Alice', password: 'court' })).status, 400);
  const ok = await c.post('/api/auth/register', { username: 'Alice', password: 'motdepasse-solide' });
  assert.equal(ok.status, 201);
  assert.ok(!JSON.stringify(ok.data).includes('pass'));
  const setCookie = ok.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/i); assert.match(setCookie, /SameSite=Lax/i);
  assert.equal((await client().post('/api/auth/register', { username: 'alice', password: 'motdepasse-solide' })).status, 409); // insensible à la casse
});

test('mot de passe : haché avec scrypt, jamais en clair', async () => {
  const row = db.prepare("SELECT pass_hash FROM users WHERE username_lower = 'alice'").get();
  assert.match(row.pass_hash, /^scrypt\$32768\$8\$3\$/);
  assert.ok(!row.pass_hash.includes('motdepasse'));
});

test('sessions : jeton stocké sous forme de hash, déconnexion invalide la session', async () => {
  const c = client();
  await c.post('/api/auth/login', { username: 'alice', password: 'motdepasse-solide' });
  assert.equal((await c.get('/api/profile')).status, 200);
  const raw = db.prepare('SELECT id FROM sessions').all().map(r => r.id);
  assert.ok(raw.every(id => /^[0-9a-f]{64}$/.test(id)));
  await c.post('/api/auth/logout');
  assert.equal((await c.get('/api/profile')).status, 401);
});

test('CSRF : origine étrangère et Content-Type non JSON refusés', async () => {
  const c = await signup('Bob');
  assert.equal((await c.post('/api/ram/daily', {}, { Origin: 'https://evil.example' })).status, 403);
  const r2 = await c.call('POST', '/api/ram/daily', undefined, { 'Content-Type': 'text/plain' });
  assert.equal(r2.status, 415);
});

test('limitation de débit sur la connexion', async () => {
  const c = client(); let last;
  for (let i = 0; i < 12; i++) last = await c.post('/api/auth/login', { username: 'alice', password: 'mauvais-mot-de-passe' });
  assert.equal(last.status, 429);
});

test('boosters : stock géré par le serveur, impossible d’en ouvrir plus', async () => {
  const c = await signup('Carol');
  const first = await c.post('/api/boosters/open', {});
  assert.equal(first.status, 200);
  assert.equal(first.data.packs[0].length, 5);
  assert.equal(first.data.profile.boosters.count, 3);
  const all = await c.post('/api/boosters/open', { all: true });
  assert.equal(all.data.packs.length, 3);
  assert.equal(all.data.profile.boosters.count, 0);
  assert.equal((await c.post('/api/boosters/open', {})).status, 400);
  const col = (await c.get('/api/collection')).data.collection;
  assert.equal(Object.values(col).reduce((a, b) => a + b, 0), 20);
});

test('boutique : prix imposé par le serveur, un client ne peut pas tricher', async () => {
  const c = await signup('Dave');
  const r = await c.post('/api/shop/pack', { tier: 'standard', cost: 0, cardIds: ['arcanus'] });
  assert.equal(r.status, 200);
  assert.equal(r.data.profile.ram, 60 - 15); // cost:0 ignoré
  assert.equal(r.data.cards.length, 3);
  assert.equal((await c.post('/api/shop/pack', { tier: 'gratuit' })).status, 400);
  const shop = (await c.get('/api/shop')).data;
  const pricey = shop.showcase[0]; // ≥ 250 RAM alors qu'on en a 45
  assert.equal((await c.post('/api/shop/card', { cardId: pricey.card.id })).status, 400);
  assert.equal((await c.post('/api/shop/card', { cardId: 'carte-hors-vitrine' })).status, 400);
});

test('RAM quotidienne : une fois par 24 h ; recyclage vérifié', async () => {
  const c = await signup('Erin');
  assert.equal((await c.post('/api/ram/daily')).data.profile.ram, 100);
  assert.equal((await c.post('/api/ram/daily')).status, 400);
  assert.equal((await c.post('/api/ram/recycle', { cardId: 'inconnue' })).status, 404);
  const open = await c.post('/api/boosters/open', {});
  const card = open.data.packs[0][0];
  const before = (await c.get('/api/profile')).data.profile.ram;
  const rec = await c.post('/api/ram/recycle', { cardId: card.id, quantity: 1 });
  assert.equal(rec.status, 200); assert.ok(rec.data.profile.ram > before);
  assert.equal((await c.post('/api/ram/recycle', { cardId: card.id, quantity: 999 })).status, 400);
});

test('marché : séquestre, enchères avec remboursement, achat à prix fixe', async () => {
  const seller = await signup('Seller'); const b1 = await signup('Bidder1'); const b2 = await signup('Bidder2');
  const pack = (await seller.post('/api/boosters/open', {})).data.packs[0];
  const [c1, c2] = [pack[0], pack[1]];

  assert.equal((await seller.post('/api/market/create', { cardId: c1.id, type: 'auction', price: 10, durationMinutes: 5 })).status, 201);
  assert.equal((await seller.post('/api/market/create', { cardId: 'nope', type: 'fixed', price: 10 })).status, 404);
  assert.equal((await seller.post('/api/market/create', { cardId: c1.id, type: 'fixed', price: -5 })).status, 400);

  const list = (await b1.get('/api/market')).data.listings; const auction = list.find(l => l.type === 'auction');
  assert.equal((await seller.post('/api/market/bid', { listingId: auction.id, amount: 20 })).status, 400); // propre annonce
  assert.equal((await b1.post('/api/market/bid', { listingId: auction.id, amount: 5 })).status, 400);       // sous le minimum
  assert.equal((await b1.post('/api/market/bid', { listingId: auction.id, amount: 9999 })).status, 400);    // RAM insuffisants
  assert.equal((await b1.post('/api/market/bid', { listingId: auction.id, amount: 30 })).data.profile.ram, 30);
  const r2 = await b2.post('/api/market/bid', { listingId: auction.id, amount: 40 });
  assert.equal(r2.data.profile.ram, 20);
  assert.equal((await b1.get('/api/profile')).data.profile.ram, 60); // b1 remboursé

  // Clôture : l'acheteur reçoit la carte, le vendeur est payé
  db.prepare('UPDATE market SET end_time = ? WHERE id = ?').run(Date.now() - 1, auction.id);
  await b1.get('/api/market');
  assert.equal((await b2.get('/api/collection')).data.collection[c1.id], 1);
  assert.equal((await seller.get('/api/profile')).data.profile.ram, 100);

  // Prix fixe
  await seller.post('/api/market/create', { cardId: c2.id, type: 'fixed', price: 25 });
  const fixed = (await b1.get('/api/market')).data.listings.find(l => l.type === 'fixed');
  assert.equal((await b1.post('/api/market/buy', { listingId: fixed.id })).data.profile.ram, 35);
  assert.equal((await b2.post('/api/market/buy', { listingId: fixed.id })).status, 404); // déjà vendue
});

test('échanges : atomiques et vérifiés des deux côtés', async () => {
  const a = await signup('TraderA'); const b = await signup('TraderB');
  const ca = (await a.post('/api/boosters/open', {})).data.packs[0][0];
  const owned = (await a.get('/api/collection')).data.collection;
  let cb;
  for (let i = 0; i < 3 && !cb; i++) cb = (await b.post('/api/boosters/open', {})).data.packs[0].find(x => x.id !== ca.id && !owned[x.id]);
  assert.ok(cb, 'B doit avoir une carte que A ne possède pas');
  assert.equal((await a.post('/api/trades/create', { offeredCardId: cb.id, wantedCardId: ca.id })).status, 400); // ne possède pas
  assert.equal((await a.post('/api/trades/create', { offeredCardId: ca.id, wantedCardId: cb.id })).status, 201);
  const t = (await b.get('/api/trades')).data.trades[0];
  assert.equal((await a.post('/api/trades/accept', { tradeId: t.id })).status, 400); // sa propre offre
  assert.equal((await b.post('/api/trades/accept', { tradeId: t.id })).status, 200);
  const colA = (await a.get('/api/collection')).data.collection;
  assert.ok(colA[cb.id] >= 1);
});

test('classement + fichiers sensibles non exposés', async () => {
  const c = await signup('Ranker');
  const r = await c.get('/api/ranking');
  assert.equal(r.status, 200); assert.ok(r.data.rankings.ram.length >= 1);
  assert.ok(Array.isArray(r.data.rankings.memory)); assert.equal(r.data.rankings.quiz, undefined);
  for (const p of ['/data/cards.json', '/server/data/quiz.json', '/Image_TCG/../server/data/quiz.json', '/.env', '/server/data/test.db']) {
    const res = await fetch(base + p); assert.notEqual(res.status, 200, p);
    assert.ok(!(await res.text()).includes('card_'), p + ' ne doit pas exposer le catalogue brut');
  }
  const headers = (await fetch(base + '/healthz')).headers;
  assert.match(headers.get('content-security-policy'), /default-src 'self'/);
  assert.match(headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('x-powered-by'), null);
});

test('erreurs : pas de fuite d’information interne', async () => {
  const c = await signup('Errs');
  const res = await fetch(base + '/api/ram/recycle', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, Cookie: '' }, body: '{not json' });
  assert.ok([400, 401].includes(res.status));
  const bad = await c.call('POST', '/api/ram/recycle', undefined);
  assert.ok(bad.status >= 400 && bad.status < 500);
});

test('logo et images de cartes sont servis (types MIME image/png)', async () => {
  const { cards } = await import('../src/catalog.js');
  const img = await fetch(base + cards[0].image);
  assert.equal(img.status, 200); assert.match(img.headers.get('content-type'), /^image\//);
  if (fs.existsSync(new URL('../../client/dist/index.html', import.meta.url))) { // front buildé (CI : après `npm run build`)
    const logo = await fetch(base + '/logo_carte.png');
    assert.equal(logo.status, 200); assert.equal(logo.headers.get('content-type'), 'image/png');
    assert.ok(Number(logo.headers.get('content-length')) > 1000, 'logo non vide');
  }
});

// ============================ MEMORY ============================
const vulgaris = cards.filter(c => c.rarete === 'vulgaris');
/** Donne au joueur n cartes Vulgaris différentes, avec des valeurs de paire contrôlées par le test. */
function giveVulgaris(name, values) {
  const uid = userId(name);
  values.forEach((v, i) => {
    vulgaris[i].memoryRam = v;
    db.prepare('INSERT OR REPLACE INTO collection (user_id, card_id, qty) VALUES (?, ?, 1)').run(uid, vulgaris[i].id);
  });
  return values.map((_, i) => vulgaris[i].id);
}
const tilesOf = name => JSON.parse(db.prepare('SELECT tiles FROM memory_sessions WHERE user_id = ?').get(userId(name)).tiles);
const ramOf = name => db.prepare('SELECT ram FROM users WHERE id = ?').get(userId(name)).ram;
const idx = (tiles, cardId) => tiles.map((t, i) => t === cardId ? i : -1).filter(i => i >= 0);

test('memory : les anciennes routes du quiz n’existent plus', async () => {
  const c = await signup('NoQuiz');
  assert.equal((await c.post('/api/quiz/start')).status, 404);
  const p = (await c.get('/api/profile')).data.profile;
  assert.equal(p.penalty, undefined); assert.equal(p.bestQuizStreak, undefined); assert.equal(p.bestMemoryGain, 0);
});

test('memory : impossible de jouer sans assez de cartes Vulgaris différentes', async () => {
  const c = await signup('Pauvre');
  let r = await c.get('/api/memory');
  assert.equal(r.data.canPlay, false); assert.equal(r.data.pairs, 0);
  assert.equal((await c.post('/api/memory/start')).status, 400);
  giveVulgaris('Pauvre', [4]); // une seule carte : pas assez
  r = await c.get('/api/memory'); assert.equal(r.data.pairs, 1); assert.match(r.data.reason, /au moins 2/);
  assert.equal((await c.post('/api/memory/start')).status, 400);
  assert.equal((await c.post('/api/memory/flip', { index: 0 })).status, 400); // aucune partie
});

test('memory : la grille est doublée, mélangée, et son contenu ne fuit jamais au démarrage', async () => {
  const c = await signup('Joueur1');
  const ids = giveVulgaris('Joueur1', [5, 3, 2, 1]);
  // les cartes non Vulgaris ne comptent pas
  const rare = cards.find(x => x.rarete !== 'vulgaris');
  db.prepare('INSERT INTO collection (user_id, card_id, qty) VALUES (?, ?, 3)').run(userId('Joueur1'), rare.id);

  const pre = (await c.get('/api/memory')).data;
  assert.equal(pre.pairs, 4); assert.equal(pre.maxRam, 11); // gain max = somme des valeurs des paires (5+3+2+1)

  const start = await c.post('/api/memory/start');
  assert.equal(start.status, 200);
  assert.equal(start.data.tiles, 8); assert.equal(start.data.pairs, 4); assert.equal(start.data.maxRam, 11);
  const body = JSON.stringify(start.data);
  for (const id of [...ids, rare.id]) assert.ok(!body.includes(id), 'identité de carte divulguée au démarrage');
  const tiles = tilesOf('Joueur1');
  assert.equal(tiles.length, 8);
  for (const id of ids) assert.equal(idx(tiles, id).length, 2); // chaque carte exactement en double
  assert.ok(!tiles.includes(rare.id));
});

test('memory : paires, erreurs (prix de la 1re carte), plancher à 0 et fin de partie', async () => {
  const c = await signup('Joueur2');
  const [A, B, C, D] = giveVulgaris('Joueur2', [5, 3, 2, 1]);
  await c.post('/api/memory/start');
  const t = tilesOf('Joueur2');
  const start = ramOf('Joueur2');
  const flip = (i) => c.post('/api/memory/flip', { index: i });

  // a) Erreur avec cagnotte vide : rien n'est retiré (le gain net ne peut pas être négatif)
  let r = await flip(idx(t, B)[0]); assert.equal(r.data.result, 'first'); assert.equal(r.data.cardId, B);
  r = await flip(idx(t, C)[0]);
  assert.equal(r.data.result, 'miss'); assert.equal(r.data.penalty, 3); assert.equal(r.data.loss, 0);
  assert.equal(r.data.second.cardId, C); assert.equal(ramOf('Joueur2'), start);

  // b) Paire A trouvée : +5
  await flip(idx(t, A)[0]); r = await flip(idx(t, A)[1]);
  assert.equal(r.data.result, 'match'); assert.equal(r.data.gain, 5); assert.equal(r.data.earned, 5);
  assert.equal(ramOf('Joueur2'), start + 5);

  // c) Erreur : 1re carte = B (3), 2e = C (2) → on retire 3 (prix de la paire de la 1re carte), pas 2
  await flip(idx(t, B)[0]); r = await flip(idx(t, C)[0]);
  assert.equal(r.data.result, 'miss'); assert.equal(r.data.penalty, 3); assert.equal(r.data.loss, 3);
  assert.equal(r.data.earned, 2); assert.equal(ramOf('Joueur2'), start + 2);

  // d) Nouvelle erreur : pénalité 3 mais cagnotte = 2 → on ne retire que 2
  await flip(idx(t, B)[0]); r = await flip(idx(t, D)[0]);
  assert.equal(r.data.penalty, 3); assert.equal(r.data.loss, 2); assert.equal(r.data.earned, 0);
  assert.equal(ramOf('Joueur2'), start); assert.equal(r.data.errors, 3);

  // e) Cases déjà appariées ou déjà retournées : refusées
  assert.equal((await flip(idx(t, A)[0])).status, 400);
  await flip(idx(t, B)[0]);
  assert.equal((await flip(idx(t, B)[0])).status, 400);
  assert.equal((await flip(-1)).status, 400); assert.equal((await flip(1000)).status, 400); assert.equal((await flip(8)).status, 400);
  r = await flip(idx(t, B)[1]); assert.equal(r.data.gain, 3);

  // f) Fin de partie
  await flip(idx(t, C)[0]); await flip(idx(t, C)[1]);
  await flip(idx(t, D)[0]); r = await flip(idx(t, D)[1]);
  // Net = 11 (maximum : 5+3+2+1) − 5 perdus en erreurs (3 puis 2) = 6
  assert.equal(r.data.finished, true); assert.equal(r.data.earned, 6);
  assert.equal(ramOf('Joueur2'), start + 6);
  assert.equal(r.data.profile.bestMemoryGain, 6);
  assert.equal((await flip(0)).status, 400); // session terminée
  assert.equal(db.prepare('SELECT COUNT(*) n FROM memory_sessions WHERE user_id = ?').get(userId('Joueur2')).n, 0);
});

test('memory : le client ne peut pas imposer un gain, et abandonner garde la RAM déjà gagnée', async () => {
  const c = await signup('Joueur3');
  const [A] = giveVulgaris('Joueur3', [7, 1]);
  await c.post('/api/memory/start'); const t = tilesOf('Joueur3'); const start = ramOf('Joueur3');
  await c.post('/api/memory/flip', { index: idx(t, A)[0], gain: 9999, matched: true });
  const r = await c.post('/api/memory/flip', { index: idx(t, A)[1], gain: 9999 });
  assert.equal(r.data.gain, 7);
  const q = await c.post('/api/memory/quit');
  assert.equal(q.data.earned, 7); assert.equal(q.data.profile.ram, start + 7); assert.equal(q.data.profile.bestMemoryGain, 7);
  assert.equal((await c.post('/api/memory/flip', { index: 0 })).status, 400);
  // Relancer remplace proprement une partie en cours
  await c.post('/api/memory/start'); await c.post('/api/memory/start');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM memory_sessions WHERE user_id = ?').get(userId('Joueur3')).n, 1);
});

test('memory : plafond quotidien de RAM', async () => {
  const c = await signup('Joueur4');
  const [A, B] = giveVulgaris('Joueur4', [5, 5]);
  const saved = MEMORY.dailyRamCap; MEMORY.dailyRamCap = 7;
  try {
    await c.post('/api/memory/start'); const t = tilesOf('Joueur4'); const start = ramOf('Joueur4');
    await c.post('/api/memory/flip', { index: idx(t, A)[0] });
    let r = await c.post('/api/memory/flip', { index: idx(t, A)[1] });
    assert.equal(r.data.gain, 5);
    await c.post('/api/memory/flip', { index: idx(t, B)[0] });
    r = await c.post('/api/memory/flip', { index: idx(t, B)[1] });
    assert.equal(r.data.gain, 2); assert.equal(r.data.finished, true); // 7 - 5 = 2 restants
    assert.equal(ramOf('Joueur4'), start + 7);
    const pre = (await c.get('/api/memory')).data;
    assert.equal(pre.canPlay, false); assert.match(pre.reason, /Plafond quotidien/);
    assert.equal((await c.post('/api/memory/start')).status, 400);
  } finally { MEMORY.dailyRamCap = saved; }
});

test('memory : valeur par défaut quand une carte n’a pas de memoryRam', async () => {
  const c = await signup('Joueur5');
  const uid = userId('Joueur5');
  vulgaris[10].memoryRam = null; vulgaris[11].memoryRam = null;
  for (const v of [vulgaris[10], vulgaris[11]]) db.prepare('INSERT INTO collection (user_id, card_id, qty) VALUES (?, ?, 1)').run(uid, v.id);
  assert.equal((await c.get('/api/memory')).data.maxRam, 2 * MEMORY.defaultPairRam);
});

test('migration : une base créée avant le Memory est mise à jour sans perte', async () => {
  const { execFileSync } = await import('node:child_process');
  const { default: Database } = await import('better-sqlite3');
  const oldPath = path.join(tmp, 'old.db');
  const old = new Database(oldPath);
  old.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, username_lower TEXT NOT NULL UNIQUE,
    pass_hash TEXT NOT NULL, ram INTEGER NOT NULL DEFAULT 60, booster_count INTEGER NOT NULL DEFAULT 4, booster_ts INTEGER NOT NULL,
    last_daily INTEGER NOT NULL DEFAULT 0, best_quiz_streak INTEGER NOT NULL DEFAULT 0, penalty_until INTEGER NOT NULL DEFAULT 0,
    penalty_reduction REAL NOT NULL DEFAULT 0, quiz_day TEXT NOT NULL DEFAULT '', quiz_day_ram INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
    CREATE TABLE quiz_sessions (user_id INTEGER PRIMARY KEY);
    INSERT INTO users (username, username_lower, pass_hash, ram, booster_ts, created_at) VALUES ('Ancien','ancien','x',123,0,'2026-01-01');`);
  old.close();
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', `
    const { db } = await import(${JSON.stringify(new URL('../src/db.js', import.meta.url).href)});
    const cols = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
    const quiz = db.prepare("SELECT name FROM sqlite_master WHERE name='quiz_sessions'").get();
    const mem = db.prepare("SELECT name FROM sqlite_master WHERE name='memory_sessions'").get();
    const u = db.prepare('SELECT ram, best_memory_gain FROM users').get();
    console.log(JSON.stringify({ cols: cols.filter(c => c.includes('memory')), quiz: !!quiz, mem: !!mem, u }));`],
    { env: { ...process.env, DB_PATH: oldPath }, encoding: 'utf-8' });
  const r = JSON.parse(out.trim().split('\n').pop());
  assert.deepEqual(r.cols.sort(), ['best_memory_gain', 'memory_day', 'memory_day_ram']);
  assert.equal(r.quiz, false); assert.equal(r.mem, true); assert.deepEqual(r.u, { ram: 123, best_memory_gain: 0 });
});
