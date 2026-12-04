import fs from 'node:fs';
import { config } from './config.js';

export const RARITIES = ['vulgaris', 'insolitus', 'rarus', 'eximius', 'legendarius', 'mythicus', 'arcanus'];

function load() {
  const raw = JSON.parse(fs.readFileSync(config.cardsFile, 'utf-8'));
  const seen = new Set();
  const cards = [];
  for (const c of raw) {
    const id = String(c.id || c.nom || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const rarete = String(c.rarete || 'vulgaris').toLowerCase();
    cards.push({
      id,
      nom: String(c.nom || id),
      role: String(c.role || ''),
      rarete: RARITIES.includes(rarete) ? rarete : 'vulgaris',
      rang: c.rangApparition ?? null,
      image: '/' + encodeURI(String(c.image || '').replace(/^\/+/, '')),
      description: String(c.description || ''),
      // Valeur (en RAM) de la paire de cette carte au Memory ; null = valeur par défaut
      memoryRam: Number.isInteger(c.memoryRam) && c.memoryRam >= 0 ? c.memoryRam : null,
      stats: {
        cafe: Number(c.stats?.cafe) || 0,
        ram: Number(c.stats?.ram ?? c.stats?.ects) || 0
      }
    });
  }
  return cards;
}

// Le catalogue est chargé une fois : il vit sur le serveur, pas dans un fichier servi tel quel.
export const cards = load();
export const cardById = new Map(cards.map(c => [c.id, c]));
export const hasCard = id => cardById.has(id);
export const cardsOfTiers = tiers => cards.filter(c => tiers.includes(c.rarete));
