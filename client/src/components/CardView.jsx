import { rarityOf } from '../rarity.js';

/** Face d'une carte. Tout le texte passe par React (échappé) : aucun HTML injecté. */
export default function CardView({ card, qty, dim = false, children, onClick }) {
  if (!card) return null;
  const r = rarityOf(card);
  return (
    <article className={`card${dim ? ' dim' : ''}`} style={{ '--rc': r.color }} onClick={onClick}>
      <div className="card-img"><img src={card.image} alt={card.nom} loading="lazy" draggable="false" /></div>
      <div className="card-body">
        <strong className="card-name">{card.nom}</strong>
        <span className="rarity-tag">{r.label}</span>
        <div className="card-stats"><span title="Café">☕ {card.stats.cafe}</span><span title="RAM">🧠 {card.stats.ram}</span></div>
        {card.description && <p className="card-desc">{card.description}</p>}
      </div>
      {qty !== undefined && <div className="card-qty">×{qty}</div>}
      {children}
    </article>
  );
}
