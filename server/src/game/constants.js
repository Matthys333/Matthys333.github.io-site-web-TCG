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

export const QUIZ = {
  penaltyMs: 15 * MINUTE,
  wrongPenalty: 0.10,
  cheatPenalty: 0.30,
  streakBonusAt: 10,
  reward: 5,
  bonusReward: 10,
  hardcoreAfter: 10,
  questionTimeLimitMs: 45 * SECOND,
  dailyRamCap: 300
};

export const MARKET = { maxPrice: 1_000_000, defaultMinutes: 5, maxMinutes: 24 * 60, maxListingsPerUser: 20 };
export const TRADES = { maxPerUser: 10 };
