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

test('quiz : la bonne réponse ne fuit jamais, une réponse ne vaut qu’une fois', async () => {
  const c = await signup('Quizzer'); const uid = userId('Quizzer');
  const start = await c.post('/api/quiz/start');
  assert.equal(start.status, 200);
  assert.ok(!JSON.stringify(start.data).match(/answer|isRight|correct/i));

  const correctIndex = () => { const s = db.prepare('SELECT * FROM quiz_sessions WHERE user_id = ?').get(uid); const q = JSON.parse(fs.readFileSync('data/quiz.json')); const all = [...q.standard, ...q.hardcore]; const qq = all.find(x => x.id === s.pending_id); return JSON.parse(s.pending_order).indexOf(qq.answer); };

  const ok = await c.post('/api/quiz/answer', { optionIndex: correctIndex() });
  assert.equal(ok.data.correct, true); assert.equal(ok.data.reward, 5); assert.equal(ok.data.profile.ram, 65);
  // Le client n'envoie jamais "isCorrect" : un faux champ est ignoré
  const forged = await c.post('/api/quiz/answer', { optionIndex: (correctIndex() + 1) % 3, isCorrect: true });
  assert.equal(forged.data.correct, false);
  assert.ok(forged.data.profile.penalty.active);
  assert.equal((await c.post('/api/quiz/answer', { optionIndex: 0 })).status, 400); // plus de question en cours
  assert.equal(forged.data.profile.bestQuizStreak, 1);
});

test('quiz : plafond quotidien de RAM', async () => {
  const c = await signup('Farmer'); const uid = userId('Farmer');
  await c.post('/api/quiz/start');
  const q = JSON.parse(fs.readFileSync('data/quiz.json')); const all = [...q.standard, ...q.hardcore];
  let total = 0;
  for (let i = 0; i < 100; i++) {
    const s = db.prepare('SELECT * FROM quiz_sessions WHERE user_id = ?').get(uid);
    const idx = JSON.parse(s.pending_order).indexOf(all.find(x => x.id === s.pending_id).answer);
    const r = await c.post('/api/quiz/answer', { optionIndex: idx });
    total += r.data.reward;
    if (r.data.capped && r.data.reward === 0) break;
  }
  assert.equal(total, 300);
});

test('classement + fichiers sensibles non exposés', async () => {
  const c = await signup('Ranker');
  const r = await c.get('/api/ranking');
  assert.equal(r.status, 200); assert.ok(r.data.rankings.ram.length >= 1);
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
