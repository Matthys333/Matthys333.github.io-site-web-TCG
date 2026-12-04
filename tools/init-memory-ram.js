// Ajoute le champ `memoryRam` (valeur en RAM de la paire au Memory) à chaque carte Vulgaris qui n'en a pas.
// N'écrase JAMAIS une valeur existante. Usage :  npm run memory:init [valeur_par_defaut]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'cards.json');
const value = process.argv[2] === undefined ? 1 : Number(process.argv[2]);
if (!Number.isInteger(value) || value < 0) { console.error('La valeur par défaut doit être un entier ≥ 0.'); process.exit(1); }

const cards = JSON.parse(fs.readFileSync(file, 'utf-8'));
let added = 0;
for (const c of cards) {
  if (String(c.rarete).toLowerCase() === 'vulgaris' && c.memoryRam === undefined) { c.memoryRam = value; added++; }
}
fs.writeFileSync(file, JSON.stringify(cards, null, 2) + '\n');
console.log(`memoryRam = ${value} ajouté à ${added} carte(s) Vulgaris. Modifiez ensuite les valeurs directement dans data/cards.json.`);
