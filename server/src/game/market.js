import { db, atomic } from '../db.js';
import { addCard, gainRam } from './state.js';

/** Boucle interne (à appeler dans une transaction) : clôture les annonces échues. */
export function settleExpired(now = Date.now()) {
  const expired = db.prepare('SELECT * FROM market WHERE end_time <= ?').all(now);
  for (const l of expired) {
    if (l.type === 'auction' && l.highest_bidder_id) {
      addCard(l.highest_bidder_id, l.card_id);
      gainRam(l.seller_id, l.current_price);
    } else {
      addCard(l.seller_id, l.card_id); // invendue : la carte revient au vendeur
    }
    db.prepare('DELETE FROM market WHERE id = ?').run(l.id);
  }
  return expired.length;
}
export const settleExpiredAtomic = (now) => atomic(() => settleExpired(now));

export function listListings() {
  return db.prepare(`
    SELECT m.id, s.username AS seller, m.card_id AS cardId, m.type, m.starting_price AS startingPrice,
           m.current_price AS currentPrice, b.username AS highestBidder, m.created_at AS createdAt, m.end_time AS endTime
    FROM market m
    JOIN users s ON s.id = m.seller_id
    LEFT JOIN users b ON b.id = m.highest_bidder_id
    ORDER BY m.end_time ASC`).all();
}
