export const RARITY = {
  vulgaris:    { label: 'Vulgaris',    abbr: 'VUL', color: '#8b949e', bg: 'rgba(139, 148, 158, 0.2)', border: '#8b949e' },
  insolitus:   { label: 'Insolitus',   abbr: 'INS', color: '#3fb950', bg: 'rgba(63, 185, 80, 0.2)',   border: '#3fb950' },
  rarus:       { label: 'Rarus',       abbr: 'RAR', color: '#58a6ff', bg: 'rgba(88, 166, 255, 0.2)',  border: '#58a6ff' },
  eximius:     { label: 'Eximius',     abbr: 'EXI', color: '#bc8cff', bg: 'rgba(188, 140, 255, 0.2)', border: '#bc8cff' },
  legendarius: { label: 'Legendarius', abbr: 'LEG', color: '#e3b341', bg: 'rgba(227, 179, 65, 0.2)',  border: '#e3b341' },
  mythicus:    { label: 'Mythicus',    abbr: 'MYT', color: '#f85149', bg: 'rgba(248, 81, 73, 0.2)',   border: '#f85149' },
  arcanus:     { label: 'Arcanus',     abbr: 'ARC', color: '#ffffff', bg: 'linear-gradient(45deg, #ff595e, #ffca3a, #8ac926, #1982c4, #6a4c93)', border: '#ffffff' }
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
