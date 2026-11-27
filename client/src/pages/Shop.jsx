import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad, useNow } from '../hooks.js';
import { RARITY, formatDuration } from '../rarity.js';
import SpotlightCard from '../reactbits/SpotlightCard.jsx';
import CardView from '../components/CardView.jsx';
import Reveal from '../components/Reveal.jsx';

const PACK_COLORS = { standard: '#58a6ff', pro: '#bc8cff', elite: '#e3b341' };

export default function Shop() {
  const { profile, sync } = useAuth();
  const { data, error, reload } = useLoad(() => api.get('/shop'));
  const now = useNow();
  const [reveal, setReveal] = useState(null);
  const [msg, setMsg] = useState('');

  const buy = async (url, body) => {
    setMsg('');
    try { const res = sync(await api.post(url, body)); setReveal([res.cards]); reload(); }
    catch (e) { setMsg(e.message); }
  };

  if (error) return <p className="feedback err">{error}</p>;
  if (!data) return <p className="muted">Chargement…</p>;

  return (
    <>
      <h1>🛒 Boutique</h1>
      {msg && <div className="banner warn">{msg}</div>}

      <h2>📦 Packs</h2>
      <div className="grid-3">
        {data.packs.map(p => (
          <SpotlightCard key={p.tier} className="panel" spotlightColor={PACK_COLORS[p.tier]} intensity={0.2}>
            <h3>{p.label}</h3>
            <p className="muted">{p.cards} cartes</p>
            <ul className="odds">
              {p.odds.map((o, i) => <li key={i}><b>{o.p} %</b> — {o.tiers.map(t => RARITY[t].label).join(' / ')}</li>)}
            </ul>
            <button className="btn primary" disabled={profile.ram < p.cost} onClick={() => buy('/shop/pack', { tier: p.tier })}>
              Acheter • 🪙 {p.cost} RAM
            </button>
          </SpotlightCard>
        ))}
      </div>

      <h2>⭐ Vitrine du jour <span className="muted small">— change dans {formatDuration(data.refreshAt - now)}</span></h2>
      <div className="cards-grid">
        {data.showcase.map(({ card, price }) => (
          <CardView key={card.id} card={card} badge={data.collection[card.id] ? { text: `Possédée : x${data.collection[card.id]}` } : { text: 'NOUVEAU', color: '#3fb950' }}>
            <button className="btn primary small recycle" disabled={profile.ram < price} onClick={() => buy('/shop/card', { cardId: card.id })}>
              Acheter • 🪙 {price}
            </button>
          </CardView>
        ))}
      </div>

      {reveal && <Reveal packs={reveal} onClose={() => setReveal(null)} />}
    </>
  );
}
