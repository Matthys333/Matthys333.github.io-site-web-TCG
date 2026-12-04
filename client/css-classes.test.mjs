// Garde-fou : chaque classe CSS utilisée dans un composant doit avoir une règle dans une feuille de style.
// (Les tests jsdom ne calculent pas le style : sans ce test, une section CSS perdue passe inaperçue.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = new URL('./src/', import.meta.url).pathname;
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk(src);
const css = files.filter(f => f.endsWith('.css')).map(f => fs.readFileSync(f, 'utf-8')).join('\n');
const defined = new Set([...css.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map(m => m[1]));

// Classes volontairement sans règle CSS (accroches pour le JS / le DOM, ou posées dynamiquement)
const IGNORED = new Set(['active', 'inline', 'recycle', 'trade-list', 'tilted-card__front']);

// Seuls les composants réellement importés sont vérifiés (un composant en cours de développement n'est pas bloquant)
const jsx = files.filter(f => /\.jsx?$/.test(f));
const sources = jsx.map(f => [f, fs.readFileSync(f, 'utf-8')]);
const isImported = f => path.basename(f).startsWith('main.') ||
  sources.some(([g, code]) => g !== f && new RegExp(`from\\s+['"][^'"]*/${path.basename(f).replace(/\./g, '\\.')}['"]`).test(code));

test('toutes les classes utilisées dans les composants ont une règle CSS', () => {
  const missing = new Map();
  for (const f of files.filter(f => f.endsWith('.jsx') && isImported(f))) {
    const code = fs.readFileSync(f, 'utf-8');
    // className="a b" ou className={`a ${x} b`} : on ne garde que les mots statiques
    for (const m of code.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{'([^']*)'\})/g)) {
      const raw = (m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, ' ');
      for (const cls of raw.split(/\s+/).filter(Boolean)) {
        if (!/^[A-Za-z_-][\w-]*$/.test(cls) || IGNORED.has(cls) || defined.has(cls)) continue;
        (missing.get(cls) ?? missing.set(cls, new Set()).get(cls)).add(path.relative(src, f));
      }
    }
  }
  const report = [...missing].map(([c, fs_]) => `  .${c}  ← ${[...fs_].join(', ')}`).join('\n');
  assert.equal(missing.size, 0, `Classes sans règle CSS :\n${report}`);
});
