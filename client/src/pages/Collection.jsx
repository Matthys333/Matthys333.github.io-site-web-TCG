import { useMemo, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad } from '../hooks.js';
import { RARITY_ORDER } from '../rarity.js';
import CardView from '../components/CardView.jsx';

const RECYCLE = { vulgaris: 2, insolitus: 5, rarus: 12, eximius: 25, legendarius: 60, mythicus: 150, arcanus: 400 };

export default function Collection() {
  const { cardMap, sync } = useAuth();
  const { data, reload } = useLoad(() => api.get('/collection'));
  const [msg, setMsg] = useState('');
  const owned = data?.collection ?? {};

  const list = useMemo(() => Object.entries(owned)
    .map(([id, qty]) => ({ card: cardMap.get(id), qty })).filter(x => x.card)
    .sort((a, b) => RARITY_ORDER.indexOf(b.card.rarete) - RARITY_ORDER.indexOf(a.card.rarete) || a.card.nom.localeCompare(b.card.nom)),
  [owned, cardMap]);

  const recycle = async (card) => {
    const gain = RECYCLE[card.rarete];
    if (!window.confirm(`Recycler 1 exemplaire de « ${card.nom} » contre ${gain} RAM ?`)) return;
    try { const res = sync(await api.post('/ram/recycle', { cardId: card.id, quantity: 1 })); setMsg(`+${res.gained} RAM`); reload(); }
    catch (e) { setMsg(e.message); }
  };

  return (
    <>
      <h1>🗂️ Ma collection <span className="muted small">{list.reduce((n, x) => n + x.qty, 0)} cartes</span></h1>
      {msg && <div className="banner">{msg}</div>}
      {!list.length && <p className="muted">Ta collection est vide. Ouvre des boosters sur l’accueil !</p>}
      <div className="cards-grid">
        {list.map(({ card, qty }) => (
          <CardView key={card.id} card={card} qty={qty}>
            <button className="btn small recycle" onClick={() => recycle(card)}>♻️ Recycler (+{RECYCLE[card.rarete]})</button>
          </CardView>
        ))}
      </div>
    </>
  );
}
