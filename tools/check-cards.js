// Vérifie data/cards.json : ids uniques, raretés valides, images présentes. Usage : npm run check:cards
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RARITIES = ['vulgaris', 'insolitus', 'rarus', 'eximius', 'legendarius', 'mythicus', 'arcanus'];
const cards = JSON.parse(fs.readFileSync(path.join(root, 'data/cards.json'), 'utf-8'));

let errors = 0, missingMemory = 0;
const ids = new Set();
for (const c of cards) {
  const id = c.id || c.nom;
  if (ids.has(id)) { console.error('ID en double :', id); errors++; }
  ids.add(id);
  if (!RARITIES.includes(String(c.rarete).toLowerCase())) { console.error('Rareté inconnue :', id, c.rarete); errors++; }
  if (c.memoryRam !== undefined && !(Number.isInteger(c.memoryRam) && c.memoryRam >= 0)) {
    console.error('memoryRam doit être un entier ≥ 0 :', id, c.memoryRam); errors++;
  }
  if (String(c.rarete).toLowerCase() === 'vulgaris' && c.memoryRam === undefined) missingMemory++;
  const file = path.join(root, String(c.image || '').replace(/^\/+/, ''));
  if (!file.startsWith(path.join(root, 'Image_TCG'))) { console.error('Chemin d’image suspect :', id, c.image); errors++; }
  else if (!fs.existsSync(file)) { console.error('Image introuvable :', id, c.image); errors++; }
}
if (missingMemory) console.warn(`⚠ ${missingMemory} carte(s) Vulgaris sans "memoryRam" : la valeur par défaut sera utilisée (npm run memory:init pour créer le champ).`);
console.log(`${cards.length} cartes vérifiées, ${errors} erreur(s).`);
process.exit(errors ? 1 : 0);
