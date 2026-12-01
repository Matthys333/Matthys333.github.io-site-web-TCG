import { rarityOf } from '../rarity.js';

/**
 * Carte « plein art » (design d'origine : image en fond, bandeau nom + rareté, dégradé, stats).
 * `locked` = carte non possédée (grisée). `badge` = {text, color} pour surcharger le badge.
 * Les actions (`children`) s'affichent SOUS la carte. Tout le texte passe par React (échappé).
 */
export default function CardView({ card, qty, locked = false, badge, children, onClick }) {
  if (!card) return null;
  const r = rarityOf(card);
  const b = badge ?? (locked ? { text: '🔒 0', color: '#8b949e' } : qty > 1 ? { text: `x${qty}` } : null);
  return (
    <div className="card-wrap">
      <article className={`tcg-card${locked ? ' locked' : ''}`} style={{ borderColor: locked ? undefined : r.border }} onClick={onClick}>
        <img src={card.image} alt={card.nom} className="card-bg-image" loading="lazy" draggable="false" />
        {b && <div className="card-quantity-badge" style={b.color ? { color: b.color, borderColor: b.color } : undefined}>{b.text}</div>}
        <div className="card-header-info">
          <span className="card-name">{card.nom}</span>
          <span className="card-rarity" style={{ background: r.bg, color: r.color, borderColor: r.border }}>{r.abbr}</span>
        </div>
        <div className="card-stats">
          <span className="stat-cafe">☕ {card.stats.cafe} Café</span>
          <span className="stat-ram">📜 {card.stats.ram} RAM</span>
        </div>
        <p className="card-desc">// {card.description || 'Pas de description.'}</p>
      </article>
      {children}
    </div>
  );
}
