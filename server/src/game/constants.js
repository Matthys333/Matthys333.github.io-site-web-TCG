export const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

export const STARTING_RAM = 60;

export const BOOSTER = { cooldownMs: 10 * MINUTE, max: 6, start: 4, cardsPerBooster: 5 };

export const DAILY = { reward: 40, cooldownMs: DAY };

export const RANKING_POINTS = { vulgaris: 1, insolitus: 3, rarus: 8, eximius: 20, legendarius: 50, mythicus: 120, arcanus: 300 };
export const RECYCLE_VALUES = { vulgaris: 2, insolitus: 5, rarus: 12, eximius: 25, legendarius: 60, mythicus: 150, arcanus: 400 };

// Prix à l'unité des cartes de la vitrine du jour
export const SHOP_PRICES = { eximius: 250, legendarius: 500, mythicus: 1000, arcanus: 1500 };
export const SHOWCASE_SIZE = 5;

// Les probabilités annoncées sur la page boutique, désormais réellement appliquées par le serveur.
export const PACKS = {
  standard: {
    label: 'Pack TD / TP', cost: 15, cards: 3,
    odds: [
      { p: 80, tiers: ['vulgaris', 'insolitus'] },
      { p: 18, tiers: ['rarus', 'eximius'] },
      { p: 2, tiers: ['legendarius', 'mythicus', 'arcanus'] }
    ]
  },
  pro: {
    label: 'Pack Partiels', cost: 35, cards: 3,
    odds: [
      { p: 75, tiers: ['rarus', 'eximius'] },
      { p: 20, tiers: ['legendarius'] },
      { p: 5, tiers: ['mythicus', 'arcanus'] }
    ]
  },
  elite: {
    label: 'Pack Mention TB', cost: 60, cards: 3,
    odds: [
      { p: 75, tiers: ['eximius', 'legendarius'] },
      { p: 20, tiers: ['mythicus'] },
      { p: 5, tiers: ['arcanus'] }
    ]
  }
};

// Memory RAM : paires de cartes Vulgaris possédées. La valeur d'une paire = champ `memoryRam` de la carte
// dans data/cards.json (à défaut : defaultPairRam).
export const MEMORY = {
  minPairs: 2,          // nombre minimal de cartes Vulgaris différentes pour jouer
  dailyRamCap: 300,     // plafond de RAM nette gagnée au Memory par jour (UTC) ; null = illimité
  defaultPairRam: 1     // valeur d'une paire dont la carte n'a pas de `memoryRam`
};

export const MARKET = { maxPrice: 1_000_000, defaultMinutes: 5, maxMinutes: 24 * 60, maxListingsPerUser: 20 };
export const TRADES = { maxPerUser: 10 };
