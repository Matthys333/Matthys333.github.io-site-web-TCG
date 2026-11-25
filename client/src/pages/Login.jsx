import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import Aurora from '../reactbits/Aurora.jsx';
import ShinyText from '../reactbits/ShinyText.jsx';
import SpotlightCard from '../reactbits/SpotlightCard.jsx';

export default function Login() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try { await (mode === 'login' ? login : register)(username, password); }
    catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <div className="auth-wrap">
      <div className="bg" aria-hidden="true">
        <Aurora colorStops={['#1f6feb', '#bc8cff', '#0d1117']} amplitude={1.1} blend={0.7} speed={0.6} opacity={0.8} />
      </div>
      <SpotlightCard className="auth-card" spotlightColor="#58a6ff" intensity={0.18}>
        <h1 className="logo">
          <img src="/logo_carte.png" alt="" width="56" height="56" />
          <ShinyText text="TCG L2 INFO" color="#c9d1d9" shineColor="#ffffff" speed={3} />
        </h1>
        <form onSubmit={submit} className="stack">
          <h2>{mode === 'login' ? 'Connexion' : 'Inscription'}</h2>
          <label>Identifiant
            <input value={username} onChange={e => setUsername(e.target.value)} required autoComplete="username"
              minLength={mode === 'register' ? 3 : undefined} maxLength={20} pattern={mode === 'register' ? '[A-Za-z0-9_-]{3,20}' : undefined}
              title="3 à 20 caractères : lettres, chiffres, _ ou -" placeholder="ex : Matthys" />
          </label>
          <label>Mot de passe
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={mode === 'register' ? 8 : undefined} maxLength={128} placeholder="••••••••" />
          </label>
          {mode === 'register' && <p className="muted small">8 caractères minimum. Utilise un mot de passe que tu n’emploies nulle part ailleurs.</p>}
          {error && <p className="feedback err" role="alert">{error}</p>}
          <button className="btn primary" disabled={busy}>{busy ? '…' : mode === 'login' ? 'Se connecter' : 'Créer le compte'}</button>
          <p className="muted small center">
            {mode === 'login' ? 'Pas encore de compte ? ' : 'Déjà inscrit ? '}
            <a href="#" onClick={e => { e.preventDefault(); setError(''); setMode(mode === 'login' ? 'register' : 'login'); }}>
              {mode === 'login' ? 'Créer un compte' : 'Se connecter'}
            </a>
          </p>
        </form>
      </SpotlightCard>
    </div>
  );
}
