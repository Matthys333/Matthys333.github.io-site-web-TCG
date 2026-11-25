import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useNow } from '../hooks.js';

/** Quiz RAM : les questions, l'ordre des réponses et la correction restent sur le serveur. */
export default function QuizModal({ onClose }) {
  const { sync } = useAuth();
  const [question, setQuestion] = useState(null);
  const [streak, setStreak] = useState(0);
  const [feedback, setFeedback] = useState(null); // { ok, text }
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = useNow(200);
  const running = useRef(false);

  useEffect(() => {
    let alive = true;
    running.current = true;
    api.post('/quiz/start')
      .then(res => { if (alive) { sync(res); setQuestion(res.question); } })
      .catch(e => alive && setFeedback({ ok: false, text: e.message }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Quitter l'onglet pendant une question = triche (dissuasion ; la vraie limite est le délai serveur)
  useEffect(() => {
    const onHide = async () => {
      if (!document.hidden || !running.current) return;
      running.current = false;
      try { sync(await api.post('/quiz/cheat')); } catch { /* ignore */ }
      setOver(true);
      setFeedback({ ok: false, text: '🚨 Tu as quitté l’onglet pendant le quiz : partie arrêtée et malus de −30 % sur les cartes rares pendant 15 min.' });
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [sync]);

  const answer = useCallback(async (optionIndex) => {
    if (busy || !running.current) return;
    setBusy(true);
    try {
      const res = await api.post('/quiz/answer', { optionIndex });
      sync(res);
      setStreak(res.streak);
      if (res.correct) {
        setFeedback({ ok: true, text: res.reward > 0 ? `✅ Bonne réponse ! +${res.reward} RAM` : '✅ Bonne réponse ! (plafond quotidien de RAM atteint)' });
        setQuestion(res.question);
      } else {
        running.current = false; setOver(true); setQuestion(null);
        setFeedback({ ok: false, text: res.late ? '⏱️ Trop lent ! Streak perdue et −10 % sur les cartes rares pendant 15 min.' : '❌ Mauvaise réponse ! Streak perdue et −10 % sur les cartes rares pendant 15 min.' });
      }
    } catch (e) {
      setFeedback({ ok: false, text: e.message });
    } finally { setBusy(false); }
  }, [busy, sync]);

  const quit = async () => {
    if (running.current) { running.current = false; try { sync(await api.post('/quiz/quit')); } catch { /* ignore */ } }
    onClose();
  };

  const left = question ? Math.max(0, question.deadline - now) : 0;
  const pct = question ? Math.min(100, (left / 45000) * 100) : 0;

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Quiz RAM">
      <div className="quiz">
        <div className="row between"><h2>🧠 Quiz RAM</h2><span className="chip">Streak : {streak}</span></div>
        {question && (
          <>
            <div className="timer"><div style={{ width: `${pct}%` }} /></div>
            {question.hardcore && <span className="chip warn">HARDCORE</span>}
            <p className="quiz-q">{question.q}</p>
            <div className="quiz-opts">
              {question.options.map((o, i) => (
                <button key={i} className="btn quiz-opt" disabled={busy} onClick={() => answer(i)}>{o}</button>
              ))}
            </div>
          </>
        )}
        {feedback && <p className={`feedback ${feedback.ok ? 'ok' : 'err'}`}>{feedback.text}</p>}
        {!question && !over && !feedback && <p className="muted">Chargement…</p>}
        <div className="row center"><button className="btn" onClick={quit}>{over ? 'Fermer' : 'Arrêter et encaisser'}</button></div>
      </div>
    </div>
  );
}
