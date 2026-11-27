export function getCardKey(card) {
  return String(card?.id ?? card?.nom ?? '');
}

export function getFamilyId(card) {
  if (!card) return '';
  if (card.family && String(card.family).trim()) {
    return String(card.family).trim().toLowerCase();
  }
  const baseName = String(card.nom || card.name || '')
    .split(/[—–-]/)[0]
    .replace(/\b(v\d+|alt|alternative|édition|edition|spécial|special|foil|holo)\b.*$/i, '')
    .trim()
    .toLowerCase();

  return baseName || getCardKey(card).toLowerCase();
}

export function getFamilyCards(card, allCards = []) {
  if (!card) return [];
  const targetFamily = getFamilyId(card);
  const currentKey = getCardKey(card);

  return allCards.filter(
    other => getFamilyId(other) === targetFamily && getCardKey(other) !== currentKey
  );
}