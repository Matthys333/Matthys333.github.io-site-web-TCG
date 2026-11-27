import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import CardView from './CardView.jsx';
import { getCardKey, getFamilyCards, getFamilyId } from '../utils/cardFamilies.js';

export default function CardInspectModal({
  card,
  allCards = [],
  collection = {},
  onSelectCard,
  onClose,
}) {
  const navigate = useNavigate();

  useEffect(() => {
    if (!card) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [card, onClose]);

  if (!card) return null;

  const cardKey = getCardKey(card);
  const ownedQty = Number(collection[cardKey] ?? collection[card.id] ?? collection[card.nom] ?? 0);
  const familyMembers = getFamilyCards(card, allCards);
  const familyLabel = card.family || getFamilyId(card);

  const handleSellClick = () => {
    if (ownedQty <= 0) return;
    onClose?.();
    navigate('/market', {
      state: {
        preselectedCardId: card.id || card.nom,
        cardName: card.nom,
        openCreateForm: true,
      },
    });
  };

  return (
    <div
      className="overlay inspect-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Détails de ${card.nom}`}
    >
      <div className="inspect-modal" onClick={(e) => e.stopPropagation()}>
        <div className="inspect-main">
          <div className="inspect-card-stage">
            <CardView
              card={card}
              qty={ownedQty}
              locked={ownedQty <= 0}
              badge={
                ownedQty > 0
                  ? { text: `Possédée ×${ownedQty}` }
                  : { text: '🔒 Non possédée', color: '#8b949e' }
              }
            />
          </div>

          <div className="inspect-details">
            <div className="row between wrap gap">
              <span className="chip">Famille : {familyLabel}</span>
              <button type="button" className="btn small" onClick={onClose}>
                Fermer (Échap)
              </button>
            </div>

            <h2>{card.nom}</h2>
            <p className="muted">
              {card.description || 'Aucune description disponible.'}
            </p>

            <div className="inspect-actions">
              <button
                type="button"
                className="btn primary"
                disabled={ownedQty <= 0}
                onClick={handleSellClick}
                title={
                  ownedQty > 0
                    ? 'Ouvrir le marché avec cette carte pré-sélectionnée'
                    : 'Vous devez posséder cette carte pour la mettre en vente'
                }
              >
                Vendre sur le marché
              </button>
              {ownedQty <= 0 && (
                <span className="small muted">
                  Carte absente de votre collection : vente indisponible.
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="inspect-family-section">
          <h3>Cartes associées de la famille ({familyMembers.length})</h3>
          {familyMembers.length === 0 ? (
            <p className="muted small">
              Aucune autre carte rattachée à cette famille pour le moment.
            </p>
          ) : (
            <div className="inspect-family-grid">
              {familyMembers.map((member) => {
                const memberKey = getCardKey(member);
                const memberQty = Number(
                  collection[memberKey] ?? collection[member.id] ?? collection[member.nom] ?? 0
                );
                const isOwned = memberQty > 0;

                return (
                  <div
                    key={memberKey}
                    className={`inspect-family-item ${isOwned ? 'owned' : 'missing'}`}
                  >
                    <CardView
                      card={member}
                      qty={memberQty}
                      locked={!isOwned}
                      onClick={() => onSelectCard?.(member)}
                    />
                    <span className="small muted">
                      {isOwned ? `Obtenue (×${memberQty})` : 'À découvrir (grisée)'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}