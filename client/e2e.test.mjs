// Test de bout en bout : vrai serveur Express + vraie appli React exécutée dans jsdom.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { JSDOM } from 'jsdom';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcg-e2e-'));
process.env.DB_PATH = path.join(tmp, 'e2e.db'); process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_REGISTER = '1000'; process.env.RATE_LIMIT_API = '100000';
const { createApp } = await import('../server/src/app.js');
const { db } = await import('../server/src/db.js');

let server, base, dom, win, doc, jar = '';
const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, what, ms = 6000) {
  const t = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('Timeout : ' + what + '\n' + doc.body.textContent.slice(0, 400)); await sleep(25); }
}
const $ = s => doc.querySelector(s);
const $$ = s => [...doc.querySelectorAll(s)];
const byText = (sel, txt) => $$(sel).find(e => e.textContent.includes(txt));
function type(input, value) {
  const set = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set;
  set.call(input, value); input.dispatchEvent(new win.Event('input', { bubbles: true }));
}
const click = el => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
const goto = async (label) => { click(byText('nav a', label)); await sleep(50); };

before(async () => {
  const dist = createApp();
  server = dist.listen(0); await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;

  dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: base + '/', runScripts: 'outside-only', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = async (u, o = {}) => {
        const res = await fetch(new URL(u, base), { ...o, headers: { ...(o.headers || {}), Origin: base, ...(jar && { Cookie: jar }) } });
        const sc = res.headers.get('set-cookie'); if (sc) jar = sc.startsWith('sid=') && sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
        return res;
      };
      w.IntersectionObserver = class { constructor(cb) { this.cb = cb; } observe(el) { this.cb([{ isIntersecting: true, target: el }]); } unobserve() {} disconnect() {} };
      w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      w.HTMLCanvasElement.prototype.getContext = () => null;      // pas de WebGL dans jsdom : Aurora doit se dégrader proprement
      w.scrollTo = () => {}; w.alert = () => {}; w.confirm = () => true;
      w.console.error = (...a) => { const m = a.join(' '); if (!/Not implemented/.test(m)) errors.push(m); };
    }
  });
  win = dom.window; doc = win.document;
  win.eval(fs.readFileSync(new URL('./dist-test/app.js', import.meta.url), 'utf-8'));
});
after(() => { win?.close(); server?.close(); db.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('non connecté → redirigé vers la page de connexion', async () => {
  await until(() => $('form'), 'formulaire de connexion');
  assert.equal(win.location.pathname, '/login');
  assert.match(doc.body.textContent, /Connexion/);
});

test('inscription avec un identifiant invalide : refus côté serveur', async () => {
  click(byText('a', 'Créer un compte'));
  await until(() => byText('h2', 'Inscription'), 'mode inscription');
  const [u, p] = $$('input');
  u.removeAttribute('pattern'); u.removeAttribute('minlength'); // on contourne la validation HTML pour tester le serveur
  type(u, '<script>alert(1)</script>'); type(p, 'motdepasse-solide');
  $('form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await until(() => $('.feedback.err'), 'message d’erreur');
  assert.match($('.feedback.err').textContent, /Identifiant/);
});

test('inscription valide → accueil avec RAM et boosters', async () => {
  const [u, p] = $$('input');
  type(u, 'Testeur'); type(p, 'motdepasse-solide');
  $('form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await until(() => $('.topbar'), 'barre de navigation');
  await until(() => doc.body.textContent.includes('Bienvenue'), 'accueil');
  assert.match($('.userbox').textContent, /Testeur/);
  assert.match(doc.body.textContent, /4\s*\/ 6/);
});

test('ouvrir un booster → révélation ReactBits (5 cartes retournables)', async () => {
  click(byText('button', 'Ouvrir 1'));
  await until(() => $('.reveal'), 'écran de révélation');
  assert.equal($$('.reveal-slot').length, 5);
  assert.ok($$('.tilted-card').length >= 5, 'composants TiltedCard rendus');
  click(byText('button', 'Tout révéler'));
  const done = await until(() => byText('button', 'Ajouter à ma collection'), 'bouton final');
  assert.ok($$('.reveal-face .tcg-card .card-name').length === 5);
  click(done);
  await until(() => !$('.reveal'), 'fermeture');
  assert.match(doc.body.textContent, /3\s*\/ 6/);
});

test('allocation RAM quotidienne', async () => {
  click(byText('button', 'Récupérer 40 RAM'));
  await until(() => $('.banner') && /\+40 RAM récupérés/.test($('.banner').textContent), 'bannière de confirmation');
  assert.equal(db.prepare("SELECT ram FROM users WHERE username='Testeur'").get().ram, 100);
});

test('Codex et Collection affichent les cartes', async () => {
  await goto('Codex'); await until(() => $$('.cards-grid .tcg-card').length === 67, '67 cartes du codex');
  await goto('Collection'); await until(() => /Ma collection/.test($('h1')?.textContent ?? '') && $$('.cards-grid .tcg-card').length >= 1, 'collection');
  assert.match($('h1').textContent, /5 cartes/);
});

test('Boutique : 3 packs, 5 cartes en vitrine, achat d’un pack', async () => {
  await goto('Boutique');
  await until(() => $$('.cards-grid .tcg-card').length === 5, 'vitrine');
  assert.equal($$('.odds').length, 3);
  click(byText('button', '15 RAM'));
  await until(() => $('.reveal'), 'révélation du pack');
  assert.equal($$('.reveal-slot').length, 3);
  click(byText('button', 'Tout révéler')); click(await until(() => byText('button', 'Ajouter à ma collection'), 'fin'));
  assert.equal(db.prepare("SELECT ram FROM users WHERE username='Testeur'").get().ram, 85);
});

test('Marché : publier une annonce puis la retirer', async () => {
  await goto('Marché');
  const select = await until(() => $('form select') && $$('form select')[0].options.length > 1 && $$('form select')[0], 'liste des cartes');
  select.value = select.options[1].value; select.dispatchEvent(new win.Event('change', { bubbles: true }));
  $('form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await until(() => byText('button', 'Retirer mon annonce'), 'annonce publiée');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM market').get().n, 1);
  click(byText('button', 'Retirer mon annonce'));
  await until(() => db.prepare('SELECT COUNT(*) n FROM market').get().n === 0, 'annonce retirée');
});

test('Échanges et Classement se rendent', async () => {
  await goto('Échanges'); await until(() => byText('h1', 'Échanges') && $$('form select').length === 2, 'formulaire d’échange');
  await goto('Classement'); await until(() => $('table.table tbody tr'), 'tableau');
  assert.match($('table.table').textContent, /Testeur/);
});

test('Memory : overlay, paire trouvée, erreur pénalisée, fin de partie', async () => {
  // On garantit au joueur au moins 3 cartes Vulgaris différentes (le tirage des boosters est aléatoire)
  const uid = db.prepare("SELECT id FROM users WHERE username='Testeur'").get().id;
  const vul = JSON.parse(fs.readFileSync(new URL('../data/cards.json', import.meta.url), 'utf-8')).filter(c => String(c.rarete).toLowerCase() === 'vulgaris');
  for (const c of vul.slice(0, 3)) db.prepare('INSERT INTO collection (user_id, card_id, qty) VALUES (?, ?, 1) ON CONFLICT(user_id, card_id) DO NOTHING').run(uid, c.id || c.nom);
  const vulIds = new Set(vul.map(c => c.id || c.nom));
  const pairs = db.prepare('SELECT card_id FROM collection WHERE user_id = ?').all(uid).filter(r => vulIds.has(r.card_id)).length;
  const ram = () => db.prepare('SELECT ram FROM users WHERE id = ?').get(uid).ram;
  const start = ram();

  await goto('Accueil');
  const launch = await until(() => { const b = byText('button', 'Lancer le Memory'); return b && !b.disabled && b; }, 'bouton Memory actif');
  assert.match(doc.body.textContent, new RegExp(`${pairs} paires? dans ton jeu`));
  click(launch);
  await until(() => $$('.mem-tile').length === pairs * 2, 'grille de ' + pairs * 2 + ' cases');
  assert.match($('.mem-stats').textContent, /Gain maximum/);
  assert.ok($$('.mem-tile.flipped').length === 0, 'toutes les cartes démarrent face cachée');

  const tiles = JSON.parse(db.prepare('SELECT tiles FROM memory_sessions WHERE user_id = ?').get(uid).tiles);
  const tile = i => $$('.mem-tile')[i];
  const flip = async i => { click(tile(i)); await until(() => tile(i).classList.contains('flipped'), `case ${i} retournée`); };
  const twin = i => tiles.findIndex((t, j) => t === tiles[i] && j !== i);

  // Une paire trouvée : +1 RAM (valeur par défaut) et les deux cases restent retournées
  await flip(0); click(tile(twin(0))); 
  await until(() => tile(0).classList.contains('matched') && tile(twin(0)).classList.contains('matched'), 'paire validée');
  assert.equal(ram(), start + 1);
  await until(() => /1 \/ \d+/.test($('.mem-stats').textContent) && $('.mem-event.gain'), 'compteur de paires + gain');

  // Une erreur : deux cartes différentes → on retire le prix de la paire (plafonné à la cagnotte), puis elles se recachent
  const free = tiles.map((_, i) => i).filter(i => i !== 0 && i !== twin(0));
  const a = free[0], b = free.find(i => tiles[i] !== tiles[a]);
  await flip(a); click(tile(b));
  await until(() => $('.mem-event.loss'), 'message de perte');
  assert.equal(ram(), start);                       // 1 gagné puis 1 perdu
  await until(() => $$('.mem-tile.flipped').length === 2, 'seules les 2 cases de la paire trouvée restent visibles', 4000);

  // On termine la partie
  const matchedIds = new Set([tiles[0]]);
  for (let i = 0; i < tiles.length; i++) {
    if (matchedIds.has(tiles[i])) continue;
    matchedIds.add(tiles[i]);
    await flip(i); click(tile(twin(i)));
    await until(() => tile(twin(i)).classList.contains('matched'), 'paire ' + i);
  }
  await until(() => byText('h3', 'Partie terminée') || byText('h3', 'Sans faute'), 'écran de fin');
  assert.match($('.mem-done').textContent, /RAM gagnés/);
  assert.equal(ram(), start + pairs - 1);           // `pairs` paires à 1 RAM, moins 1 RAM d'erreur
  assert.equal(db.prepare('SELECT best_memory_gain AS b FROM users WHERE id = ?').get(uid).b, pairs - 1);
  click(byText('button', 'Fermer'));
  await until(() => !$('.memory'), 'fermeture de l’overlay');
});

test('déconnexion → retour à la connexion, session invalidée côté serveur', async () => {
  click(byText('button', 'Déconnexion'));
  await until(() => byText('h2', 'Connexion'), 'page de connexion');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions').get().n, 0);
});

test('aucune erreur React / console pendant tout le parcours', () => {
  assert.deepEqual(errors, []);
});
