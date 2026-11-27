import { useMemo, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad } from '../hooks.js';
import { RARITY, RARITY_ORDER } from '../rarity.js';
import CardView from '../components/CardView.jsx';

export default function Codex() {
  const { cards } = useAuth();
  const { data } = useLoad(() => api.get('/collection'));
  const [rarity, setRarity] = useState('all');
  const [q, setQ] = useState('');
  const owned = data?.collection ?? {};

  const list = useMemo(() => cards
    .filter(c => (rarity === 'all' || c.rarete === rarity) && c.nom.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => RARITY_ORDER.indexOf(b.rarete) - RARITY_ORDER.indexOf(a.rarete) || a.nom.localeCompare(b.nom)), [cards, rarity, q]);

  return (
    <>
      <div className="row between wrap gap">
        <h1>📖 Codex <span className="muted small">{Object.keys(owned).length} / {cards.length} découvertes</span></h1>
        <div className="row gap wrap">
          <input placeholder="Rechercher…" value={q} onChange={e => setQ(e.target.value)} maxLength={40} />
          <select value={rarity} onChange={e => setRarity(e.target.value)}>
            <option value="all">Toutes les raretés</option>
            {RARITY_ORDER.map(r => <option key={r} value={r}>{RARITY[r].label}</option>)}
          </select>
        </div>
      </div>
      <div className="cards-grid">
        {list.map(c => <CardView key={c.id} card={c} locked={!owned[c.id]} qty={owned[c.id]} />)}
      </div>
      {!list.length && <p className="muted">Aucune carte ne correspond.</p>}
    </>
  );
}
