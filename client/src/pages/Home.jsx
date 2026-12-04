import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad, useNow } from '../hooks.js';
import { formatDuration } from '../rarity.js';
import SpotlightCard from '../reactbits/SpotlightCard.jsx';
import GradientText from '../reactbits/GradientText.jsx';
import Reveal from '../components/Reveal.jsx';
import MemoryModal from '../components/MemoryModal.jsx';

export default function Home() {
  const { profile, sync } = useAuth();
  const now = useNow();
  const [packs, setPacks] = useState(null);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const memory = useLoad(() => api.get('/memory'));
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const { boosters } = profile;
  const m = memory.data;
  const dailyLeft = profile.dailyReadyAt - now;

  const run = async (fn) => {
    setBusy(true); setMsg('');
    try { await fn(); } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const open = all => run(async () => {
    const res = sync(await api.post('/boosters/open', { all }));
    setPacks(res.packs);
  });
  const daily = () => run(async () => {
    const res = sync(await api.post('/ram/daily'));
    setMsg(`+${res.reward} RAM récupérés !`);
  });

  return (
    <>
      <h1><GradientText colors={['#58a6ff', '#bc8cff', '#58a6ff']} animationSpeed={6}>Bienvenue, {profile.username}</GradientText></h1>

      {msg && <div className="banner">{msg}</div>}

      <div className="grid-3">
        <SpotlightCard className="panel" spotlightColor="#58a6ff" intensity={0.16}>
          <h2>📦 Boosters</h2>
          <p className="big">{boosters.count} <span className="muted">/ {boosters.max}</span></p>
          <p className="muted">{boosters.nextAt ? `Prochain dans ${formatDuration(boosters.nextAt - now)}` : 'Stock maximum atteint'}</p>
          <div className="row gap">
            <button className="btn primary" disabled={busy || boosters.count < 1} onClick={() => open(false)}>Ouvrir 1</button>
            <button className="btn" disabled={busy || boosters.count < 2} onClick={() => open(true)}>Tout ouvrir ({boosters.count})</button>
          </div>
        </SpotlightCard>

        <SpotlightCard className="panel" spotlightColor="#e3b341" intensity={0.16}>
          <h2>🪙 Allocation RAM</h2>
          <p className="muted">+40 RAM toutes les 24 h.</p>
          <button className="btn primary" disabled={busy || dailyLeft > 0} onClick={daily}>
            {dailyLeft > 0 ? `Disponible dans ${formatDuration(dailyLeft)}` : 'Récupérer 40 RAM'}
          </button>
        </SpotlightCard>

        <SpotlightCard className="panel" spotlightColor="#3fb950" intensity={0.16}>
          <h2>🧩 Memory RAM</h2>
          {m ? (
            <p className="muted">
              Retrouve les paires de tes cartes Vulgaris : <b>{m.pairs}</b> paire{m.pairs > 1 ? 's' : ''} dans ton jeu, jusqu’à <b>{m.maxRam} RAM</b> à gagner.
              {profile.bestMemoryGain > 0 && <> Meilleur gain : <b>{profile.bestMemoryGain}</b>.</>}
            </p>
          ) : <p className="muted">Chargement…</p>}
          {m?.reason && <p className="muted small">{m.reason}</p>}
          <button className="btn primary" disabled={busy || !m?.canPlay} onClick={() => setMemoryOpen(true)}>Lancer le Memory</button>
        </SpotlightCard>
      </div>

      {packs && <Reveal packs={packs} onClose={() => setPacks(null)} />}
      {memoryOpen && <MemoryModal onClose={() => { setMemoryOpen(false); memory.reload(); }} />}
    </>
  );
}
