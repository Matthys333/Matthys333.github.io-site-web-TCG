import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad } from '../hooks.js';
import CardView from '../components/CardView.jsx';

export default function Trades() {
  const { profile, cards, cardMap } = useAuth();
  const trades = useLoad(() => api.get('/trades'));
  const coll = useLoad(() => api.get('/collection'));
  const [offered, setOffered] = useState('');
  const [wanted, setWanted] = useState('');
  const [msg, setMsg] = useState('');

  const owned = coll.data?.collection ?? {};
  const me = profile.username.toLowerCase();

  const act = async (fn, ok) => {
    setMsg('');
    try { await fn(); setMsg(ok); } catch (e) { setMsg(e.message); }
    trades.reload(); coll.reload();
  };

  return (
    <>
      <h1>🔁 Échanges</h1>
      {msg && <div className="banner">{msg}</div>}

      <form className="panel row gap wrap end" onSubmit={e => { e.preventDefault(); act(() => api.post('/trades/create', { offeredCardId: offered, wantedCardId: wanted }), 'Offre publiée.'); }}>
        <label>Je donne
          <select required value={offered} onChange={e => setOffered(e.target.value)}>
            <option value="">— une de mes cartes —</option>
            {Object.entries(owned).filter(([id]) => cardMap.has(id)).map(([id, n]) => <option key={id} value={id}>{cardMap.get(id).nom} (×{n})</option>)}
          </select>
        </label>
        <label>Je veux
          <select required value={wanted} onChange={e => setWanted(e.target.value)}>
            <option value="">— une carte du jeu —</option>
            {[...cards].sort((a, b) => a.nom.localeCompare(b.nom)).map(c => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
        </label>
        <button className="btn primary">Proposer l’échange</button>
      </form>

      <div className="trade-list">
        {(trades.data?.trades ?? []).map(t => {
          const give = cardMap.get(t.offeredCardId), want = cardMap.get(t.wantedCardId);
          if (!give || !want) return null;
          const mineT = t.username.toLowerCase() === me;
          return (
            <div key={t.id} className="panel trade">
              <div className="trade-side"><span className="muted small">{t.username} donne</span><CardView card={give} /></div>
              <div className="trade-arrow">⇄</div>
              <div className="trade-side"><span className="muted small">…contre</span><CardView card={want} badge={owned[want.id] ? { text: `Possédée : x${owned[want.id]}` } : { text: 'Non possédée', color: '#8b949e' }} /></div>
              <div className="trade-action">
                {mineT
                  ? <button className="btn small" onClick={() => act(() => api.post('/trades/cancel', { tradeId: t.id }), 'Offre annulée.')}>Annuler</button>
                  : <button className="btn primary small" disabled={!owned[want.id]} title={owned[want.id] ? '' : 'Tu ne possèdes pas la carte demandée'}
                      onClick={() => act(() => api.post('/trades/accept', { tradeId: t.id }), 'Échange effectué !')}>Accepter</button>}
              </div>
            </div>
          );
        })}
      </div>
      {trades.data && !trades.data.trades.length && <p className="muted">Aucune offre pour le moment.</p>}
    </>
  );
}
