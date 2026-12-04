import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad } from '../hooks.js';

const TABS = [
  ['ram', '🪙 RAM', 'ram', 'RAM'],
  ['rarity', '💎 Rareté', 'rarityScore', 'Points'],
  ['power', '⚡ Puissance', 'deckPowerScore', 'Puissance'],
  ['memory', '🧩 Memory', 'bestMemoryGain', 'Meilleur gain']
];
const MEDALS = ['🥇', '🥈', '🥉'];

export default function Ranking() {
  const { profile } = useAuth();
  const { data, error } = useLoad(() => api.get('/ranking'));
  const [tab, setTab] = useState('ram');
  const [, , field, label] = TABS.find(t => t[0] === tab);

  return (
    <>
      <h1>🏆 Classement</h1>
      <div className="row gap wrap">
        {TABS.map(([k, l]) => <button key={k} className={`btn small${tab === k ? ' primary' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {error && <p className="feedback err">{error}</p>}
      {data && (
        <table className="table">
          <thead><tr><th>#</th><th>Joueur</th><th>{label}</th><th>Cartes</th><th>Uniques</th></tr></thead>
          <tbody>
            {data.rankings[tab].map((p, i) => (
              <tr key={p.username} className={p.username === profile.username ? 'me' : ''}>
                <td>{MEDALS[i] ?? i + 1}</td><td>{p.username}</td><td><b>{p[field]}</b></td><td>{p.totalCards}</td><td>{p.uniqueCards}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
