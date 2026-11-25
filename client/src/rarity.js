export const RARITY = {
  vulgaris:    { label: 'Vulgaris',    color: '#8b949e' },
  insolitus:   { label: 'Insolitus',   color: '#3fb950' },
  rarus:       { label: 'Rarus',       color: '#58a6ff' },
  eximius:     { label: 'Eximius',     color: '#bc8cff' },
  legendarius: { label: 'Legendarius', color: '#e3b341' },
  mythicus:    { label: 'Mythicus',    color: '#ff7b72' },
  arcanus:     { label: 'Arcanus',     color: '#ff4fd8' }
};
export const RARITY_ORDER = Object.keys(RARITY);
export const rarityOf = card => RARITY[card?.rarete] ?? RARITY.vulgaris;
export const isHighTier = card => RARITY_ORDER.indexOf(card?.rarete) >= RARITY_ORDER.indexOf('legendarius');

export function formatDuration(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h) return `${h} h ${String(m).padStart(2, '0')} min`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}
