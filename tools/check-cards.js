// Vérifie data/cards.json : ids uniques, raretés valides, images présentes. Usage : npm run check:cards
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RARITIES = ['vulgaris', 'insolitus', 'rarus', 'eximius', 'legendarius', 'mythicus', 'arcanus'];
const cards = JSON.parse(fs.readFileSync(path.join(root, 'data/cards.json'), 'utf-8'));

let errors = 0;
const ids = new Set();
for (const c of cards) {
  const id = c.id || c.nom;
  if (ids.has(id)) { console.error('ID en double :', id); errors++; }
  ids.add(id);
  if (!RARITIES.includes(String(c.rarete).toLowerCase())) { console.error('Rareté inconnue :', id, c.rarete); errors++; }
  const file = path.join(root, String(c.image || '').replace(/^\/+/, ''));
  if (!file.startsWith(path.join(root, 'Image_TCG'))) { console.error('Chemin d’image suspect :', id, c.image); errors++; }
  else if (!fs.existsSync(file)) { console.error('Image introuvable :', id, c.image); errors++; }
}
console.log(`${cards.length} cartes vérifiées, ${errors} erreur(s).`);
process.exit(errors ? 1 : 0);
