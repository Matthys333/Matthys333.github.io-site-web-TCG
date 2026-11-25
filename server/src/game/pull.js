import { cards, cardsOfTiers } from '../catalog.js';
import { randFloat, pick } from '../random.js';

const pickFrom = (list) => pick(list.length ? list : cards);

/** Tirage d'un booster : mêmes seuils qu'avant, mais calculé côté serveur avec un CSPRNG. */
export function pullBoosterCard(penaltyReduction = 0) {
  const rand = randFloat() * 100 + penaltyReduction * 100;
  let tier;
  if (rand < 0.01) tier = 'arcanus';
  else if (rand < 0.09) tier = 'mythicus';
  else if (rand < 0.4) tier = 'legendarius';
  else if (rand < 1.0) tier = 'eximius';
  else if (rand < 3.5) tier = 'rarus';
  else if (rand < 15.0) tier = 'insolitus';
  else tier = 'vulgaris';
  return pickFrom(cardsOfTiers([tier]));
}

/** Tirage d'un pack de la boutique selon les probabilités annoncées. */
export function pullPackCard(pack) {
  let roll = randFloat() * 100;
  for (const entry of pack.odds) {
    if (roll < entry.p) return pickFrom(cardsOfTiers(entry.tiers));
    roll -= entry.p;
  }
  return pickFrom(cardsOfTiers(pack.odds[0].tiers));
}
