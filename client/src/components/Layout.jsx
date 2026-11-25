import { useRef } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import ClickSpark from '../reactbits/ClickSpark.jsx';
import Aurora from '../reactbits/Aurora.jsx';
import CountUp from '../reactbits/CountUp.jsx';
import ShinyText from '../reactbits/ShinyText.jsx';

const LINKS = [
  ['/', 'Accueil'], ['/codex', 'Codex'], ['/collection', 'Collection'],
  ['/shop', 'Boutique'], ['/market', 'Marché'], ['/trades', 'Échanges'], ['/ranking', 'Classement']
];

function Ram({ value }) {
  const prev = useRef(value);
  const from = prev.current;
  prev.current = value;
  return <CountUp key={value} from={from} to={value} duration={0.8} trigger="mount" />;
}

export default function Layout() {
  const { profile, logout } = useAuth();
  return (
    <ClickSpark sparkColor="#58a6ff" sparkSize={10} sparkRadius={22} sparkCount={7} duration={420}>
      <div className="bg" aria-hidden="true">
        <Aurora colorStops={['#1f6feb', '#8957e5', '#0d1117']} amplitude={0.8} blend={0.6} speed={0.5} opacity={0.55} mouseInteraction={false} />
      </div>
      <header className="topbar">
        <NavLink to="/" className="brand">
          <img src="/logo_carte.png" alt="" width="28" height="28" />
          <ShinyText text="TCG L2 INFO" color="#c9d1d9" shineColor="#ffffff" speed={3} />
        </NavLink>
        <nav>{LINKS.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}</nav>
        <div className="userbox">
          <span className="ram" title="Crédits RAM">🪙 <Ram value={profile.ram} /> RAM</span>
          <span className="who">{profile.username}</span>
          <button className="btn small" onClick={logout}>Déconnexion</button>
        </div>
      </header>
      <main className="page"><Outlet /></main>
    </ClickSpark>
  );
}
