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

test('Quiz : question servie sans réponse, réponse corrigée par le serveur', async () => {
  await goto('Accueil');
  click(await until(() => byText('button', 'Lancer le quiz'), 'bouton quiz'));
  await until(() => $('.quiz-q'), 'question');
  assert.equal($$('.quiz-opt').length, 3);
  click($$('.quiz-opt')[0]);
  await until(() => $('.feedback'), 'verdict');
  assert.match($('.feedback').textContent, /Bonne réponse|Mauvaise réponse/);
  click(byText('button', 'Arrêter') || byText('button', 'Fermer'));
  await until(() => !$('.quiz'), 'fermeture du quiz');
});

test('déconnexion → retour à la connexion, session invalidée côté serveur', async () => {
  click(byText('button', 'Déconnexion'));
  await until(() => byText('h2', 'Connexion'), 'page de connexion');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions').get().n, 0);
});

test('aucune erreur React / console pendant tout le parcours', () => {
  assert.deepEqual(errors, []);
});
