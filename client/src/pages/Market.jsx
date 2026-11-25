import { useMemo, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad, useNow } from '../hooks.js';
import { formatDuration } from '../rarity.js';
import CardView from '../components/CardView.jsx';

const DURATIONS = [[5, '5 min'], [15, '15 min'], [60, '1 h'], [360, '6 h'], [1440, '24 h']];

export default function Market() {
  const { profile, cardMap, sync } = useAuth();
  const market = useLoad(() => api.get('/market'));
  const coll = useLoad(() => api.get('/collection'));
  const now = useNow();
  const [mode, setMode] = useState('all');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({ cardId: '', type: 'fixed', price: 50, durationMinutes: 15 });
  const [bids, setBids] = useState({});

  const me = profile.username.toLowerCase();
  const owned = Object.entries(coll.data?.collection ?? {}).filter(([id]) => cardMap.has(id));

  const act = async (fn, ok) => {
    setMsg('');
    try { await fn(); if (ok) setMsg(ok); market.reload(); coll.reload(); }
    catch (e) { setMsg(e.message); market.reload(); }
  };

  const listings = useMemo(() => (market.data?.listings ?? []).filter(l => {
    const card = cardMap.get(l.cardId);
    if (!card || l.endTime <= now - 5000) return false;
    if (mode === 'mine' && l.seller.toLowerCase() !== me) return false;
    if (mode === 'bids' && l.highestBidder?.toLowerCase() !== me) return false;
    const s = q.trim().toLowerCase();
    return !s || card.nom.toLowerCase().includes(s) || l.seller.toLowerCase().includes(s);
  }), [market.data, cardMap, mode, q, me, now]);

  return (
    <>
      <h1>🏷️ Marché</h1>
      {msg && <div className="banner">{msg}</div>}

      <form className="panel row gap wrap end" onSubmit={e => { e.preventDefault(); act(async () => sync(await api.post('/market/create', { ...form, price: Number(form.price), durationMinutes: Number(form.durationMinutes) })), 'Annonce publiée.'); }}>
        <label>Carte
          <select required value={form.cardId} onChange={e => setForm({ ...form, cardId: e.target.value })}>
            <option value="">— choisir —</option>
            {owned.map(([id, n]) => <option key={id} value={id}>{cardMap.get(id).nom} (×{n})</option>)}
          </select>
        </label>
        <label>Type
          <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
            <option value="fixed">Prix fixe</option><option value="auction">Enchère</option>
          </select>
        </label>
        <label>{form.type === 'auction' ? 'Mise de départ' : 'Prix'} (RAM)
          <input type="number" min="1" max="1000000" required value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} />
        </label>
        <label>Durée
          <select value={form.durationMinutes} onChange={e => setForm({ ...form, durationMinutes: e.target.value })}>
            {DURATIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <button className="btn primary">Mettre en vente</button>
      </form>

      <div className="row gap wrap">
        {[['all', 'Tout'], ['mine', 'Mes ventes'], ['bids', 'Mes enchères']].map(([k, l]) =>
          <button key={k} className={`btn small${mode === k ? ' primary' : ''}`} onClick={() => setMode(k)}>{l}</button>)}
        <input placeholder="Carte ou vendeur…" value={q} onChange={e => setQ(e.target.value)} maxLength={40} />
      </div>

      <div className="cards-grid">
        {listings.map(l => {
          const card = cardMap.get(l.cardId);
          const mineL = l.seller.toLowerCase() === me;
          const auction = l.type === 'auction';
          const min = l.highestBidder ? l.currentPrice + 1 : l.startingPrice;
          return (
            <CardView key={l.id} card={card}>
              <div className="listing">
                <div><span className="chip">{auction ? 'Enchère' : 'Prix fixe'}</span> ⏱ {formatDuration(l.endTime - now)}</div>
                <div>Vendeur : <b>{l.seller}</b></div>
                {auction && <div>Meilleure offre : <b>{l.highestBidder ?? 'aucune'}</b></div>}
                <div className="price">🪙 {l.currentPrice} RAM</div>
                {mineL ? (
                  <button className="btn small" disabled={!!l.highestBidder} onClick={() => act(async () => sync(await api.post('/market/cancel', { listingId: l.id })), 'Annonce retirée.')}>
                    Retirer mon annonce
                  </button>
                ) : auction ? (
                  <div className="row gap">
                    <input type="number" min={min} value={bids[l.id] ?? min} onChange={e => setBids({ ...bids, [l.id]: e.target.value })} />
                    <button className="btn primary small" onClick={() => act(async () => sync(await api.post('/market/bid', { listingId: l.id, amount: Number(bids[l.id] ?? min) })), 'Enchère placée.')}>Enchérir</button>
                  </div>
                ) : (
                  <button className="btn primary small" onClick={() => act(async () => sync(await api.post('/market/buy', { listingId: l.id })), 'Achat effectué !')}>Acheter</button>
                )}
              </div>
            </CardView>
          );
        })}
      </div>
      {!listings.length && <p className="muted">Aucune annonce pour le moment.</p>}
    </>
  );
}
