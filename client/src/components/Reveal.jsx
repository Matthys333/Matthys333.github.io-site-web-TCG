import { useState } from 'react';
import TiltedCard from '../reactbits/TiltedCard.jsx';
import GradientText from '../reactbits/GradientText.jsx';
import ShinyText from '../reactbits/ShinyText.jsx';
import CardView from './CardView.jsx';
import { isHighTier, rarityOf } from '../rarity.js';

/** Révélation des cartes d'un ou plusieurs boosters : on clique une carte pour la retourner. */
export default function Reveal({ packs, onClose }) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState({});
  const pack = packs[index];
  const allFlipped = pack.every((_, i) => flipped[`${index}-${i}`]);
  const last = index === packs.length - 1;

  const flip = (i, v) => setFlipped(f => ({ ...f, [`${index}-${i}`]: v }));
  const flipAll = () => setFlipped(f => ({ ...f, ...Object.fromEntries(pack.map((_, i) => [`${index}-${i}`, true])) }));

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Révélation des cartes">
      <div className="reveal">
        <h2>{packs.length > 1 ? `Booster ${index + 1} / ${packs.length}` : 'Nouvelles cartes !'}</h2>
        <p className="muted">Clique sur une carte pour la retourner.</p>
        <div className="reveal-grid">
          {pack.map((card, i) => {
            const r = rarityOf(card);
            const open = !!flipped[`${index}-${i}`];
            return (
              <div key={`${index}-${i}`} className="reveal-slot">
                <TiltedCard
                  imageSrc="/logo_carte.png" altText="Dos de carte" captionText="Retourner la carte"
                  containerWidth="190px" containerHeight="290px" imageWidth="190px" imageHeight="290px"
                  rotateAmplitude={10} showTooltip={false} flipped={open} onFlip={v => flip(i, v)}
                  backContent={<div className="reveal-face"><CardView card={card} /></div>}
                />
                <div className="reveal-label" style={{ color: r.color }}>
                  {open ? (isHighTier(card)
                    ? <GradientText colors={[r.color, '#ffffff', r.color]} animationSpeed={4}>{r.label}</GradientText>
                    : r.label) : '\u00A0'}
                </div>
              </div>
            );
          })}
        </div>
        <div className="row center gap">
          {!allFlipped && <button className="btn" onClick={flipAll}>Tout révéler</button>}
          {allFlipped && !last && <button className="btn primary" onClick={() => setIndex(index + 1)}>Booster suivant</button>}
          {allFlipped && last && <button className="btn primary" onClick={onClose}>
            <ShinyText text="Ajouter à ma collection" color="#0d1117" shineColor="#ffffff" speed={2.5} />
          </button>}
        </div>
      </div>
    </div>
  );
}
