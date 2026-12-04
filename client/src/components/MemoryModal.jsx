import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import CountUp from '../reactbits/CountUp.jsx';
import GradientText from '../reactbits/GradientText.jsx';
import SpotlightCard from '../reactbits/SpotlightCard.jsx';
import { rarityOf } from '../rarity.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const MISS_DISPLAY_MS = 900;

/**
 * Memory RAM. Le serveur garde la grille : le navigateur ne connaît une case qu'une fois retournée
 * (il n'y a donc rien à « lire » dans le réseau ni dans le code de la page).
 */
export default function MemoryModal({ onClose }) {
  const { sync, cardMap } = useAuth();
  const [game, setGame] = useState(null);          // { tiles, pairs, maxRam, dailyRemaining }
  const [shown, setShown] = useState({});          // index -> cardId, cases actuellement visibles
  const [matched, setMatched] = useState(() => new Set());
  const [pending, setPending] = useState(null);    // index de la 1re carte du tour
  const [earned, setEarned] = useState(0);
  const [errors, setErrors] = useState(0);
  const [busy, setBusy] = useState(false);
  const [event, setEvent] = useState(null);        // { text, kind, key }
  const [done, setDone] = useState(null);          // { earned, errors }
  const [error, setError] = useState('');
  const active = useRef(false);
  const started = useRef(false);
  const box = useRef(null);

  const begin = useCallback(async () => {
    setError(''); setDone(null); setShown({}); setMatched(new Set()); setPending(null);
    setEarned(0); setErrors(0); setEvent(null); setGame(null);
    try {
      const res = sync(await api.post('/memory/start'));
      active.current = true;
      setGame(res);
    } catch (e) { setError(e.message); }
  }, [sync]);

  useEffect(() => {
    if (started.current) return; // StrictMode monte deux fois en dev : une seule partie
    started.current = true;
    begin();
  }, [begin]);

  // À la fin de la partie, on remonte en haut pour montrer le résultat
  useEffect(() => {
    if (done && box.current) box.current.scrollTop = 0;
  }, [done]);

  const flip = async (i) => {
    if (busy || done || !game || matched.has(i) || i === pending) return;
    setBusy(true); setError('');
    try {
      const res = sync(await api.post('/memory/flip', { index: i }));
      if (res.result === 'first') {
        setShown(s => ({ ...s, [i]: res.cardId })); setPending(i);
      } else if (res.result === 'match') {
        setShown(s => ({ ...s, [i]: res.cardId }));
        setMatched(m => new Set([...m, ...res.indices]));
        setPending(null); setEarned(res.earned); setErrors(res.errors);
        setEvent({ text: res.gain > 0 ? `+${res.gain} RAM` : 'Plafond du jour atteint', kind: 'gain', key: Date.now() });
        if (res.finished) { active.current = false; setDone({ earned: res.earned, errors: res.errors }); }
      } else { // erreur
        setShown(s => ({ ...s, [res.second.index]: res.second.cardId }));
        setEarned(res.earned); setErrors(res.errors);
        setEvent({ text: res.loss > 0 ? `−${res.loss} RAM` : 'Raté !', kind: 'loss', key: Date.now() });
        await sleep(MISS_DISPLAY_MS); // le temps de mémoriser les deux cartes
        setShown(s => { const n = { ...s }; delete n[res.first.index]; delete n[res.second.index]; return n; });
        setPending(null);
      }
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const close = async () => {
    if (active.current) { active.current = false; try { sync(await api.post('/memory/quit')); } catch { /* ignoré */ } }
    onClose();
  };

  const total = game?.tiles ?? 0;
  const capped = game && game.dailyRemaining != null && game.dailyRemaining < game.maxRam;

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Memory RAM">
      <div className="memory" ref={box}>
        <div className="mem-head">
          <div className="row between wrap gap">
            <h2>🧩 Memory RAM</h2>
            <button className="btn small" onClick={close}>{done ? 'Fermer' : 'Abandonner (je garde ma cagnotte)'}</button>
          </div>
          {game && (
            <div className="mem-stats">
              <span>🎯 Gain maximum : <b>{game.maxRam} RAM</b>{capped && <small className="muted"> (plafond du jour : {game.dailyRemaining})</small>}</span>
              <span>💰 Cagnotte : <b>{earned} RAM</b></span>
              <span>✅ Paires : <b>{matched.size / 2} / {game.pairs}</b></span>
              <span>❌ Erreurs : <b>{errors}</b></span>
              {event && <span key={event.key} className={`mem-event ${event.kind}`} aria-live="polite">{event.text}</span>}
            </div>
          )}
        </div>

        {error && !game && <p className="feedback err" role="alert">{error}</p>}
        {!game && !error && <p className="muted">Préparation de la partie…</p>}

        {game && (
          <>
            <p className="muted small">Retourne deux cartes : si c’est la même, tu gagnes la valeur de la paire. Une erreur te fait perdre la valeur de la paire de la <b>première</b> carte retournée (sans jamais descendre sous 0 pour cette partie).</p>
            {error && <p className="feedback err" role="alert">{error}</p>}

            {done && (
              <SpotlightCard className="mem-done" spotlightColor={done.errors === 0 ? '#e3b341' : '#58a6ff'} intensity={0.2}>
                <h3>{done.errors === 0
                  ? <GradientText colors={['#e3b341', '#ffffff', '#e3b341']} animationSpeed={4}>Sans faute !</GradientText>
                  : 'Partie terminée'}</h3>
                <p className="big"><CountUp key={done.earned} from={0} to={done.earned} duration={1} trigger="mount" /> <span className="muted">RAM gagnés</span></p>
                <p className="muted">Maximum possible : {game.maxRam} RAM • {done.errors} erreur{done.errors > 1 ? 's' : ''}</p>
                <div className="row center gap">
                  <button className="btn primary" onClick={begin}>Rejouer</button>
                  <button className="btn" onClick={close}>Fermer</button>
                </div>
              </SpotlightCard>
            )}

            <div className="mem-grid">
              {Array.from({ length: total }, (_, i) => {
                const cardId = shown[i];
                const card = cardId ? cardMap.get(cardId) : null;
                const isMatched = matched.has(i);
                return (
                  <button key={i} type="button" className={`mem-tile${card ? ' flipped' : ''}${isMatched ? ' matched' : ''}`}
                    disabled={busy || isMatched || !!done} onClick={() => flip(i)}
                    aria-label={card ? card.nom : `Carte ${i + 1}, face cachée`}>
                    <span className="mem-inner">
                      <span className="mem-face mem-back"><img src="/logo_carte.png" alt="" draggable="false" /></span>
                      <span className="mem-face mem-front" style={card ? { borderColor: rarityOf(card).border } : undefined}>
                        {card && <><img src={card.image} alt="" draggable="false" /><span className="mem-name">{card.nom}</span></>}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

      </div>
    </div>
  );
}
