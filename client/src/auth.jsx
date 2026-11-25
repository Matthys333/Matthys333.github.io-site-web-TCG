import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setUnauthorizedHandler } from './api.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [profile, setProfile] = useState(null);
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadCards = useCallback(async () => {
    const { cards } = await api.get('/cards');
    setCards(cards);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => { setProfile(null); });
    api.get('/auth/me')
      .then(async ({ profile }) => { setProfile(profile); await loadCards(); })
      .catch(() => setProfile(null))
      .finally(() => setLoading(false));
  }, [loadCards]);

  const enter = useCallback(async (path, body) => {
    const { profile } = await api.post(path, body);
    await loadCards();
    setProfile(profile);
  }, [loadCards]);

  const value = useMemo(() => ({
    profile, loading, cards,
    cardMap: new Map(cards.map(c => [c.id, c])),
    setProfile,
    // Applique le profil renvoyé par une action (RAM, boosters…)
    sync: res => { if (res?.profile) setProfile(res.profile); return res; },
    login: (username, password) => enter('/auth/login', { username, password }),
    register: (username, password) => enter('/auth/register', { username, password }),
    logout: async () => { try { await api.post('/auth/logout'); } finally { setProfile(null); } }
  }), [profile, loading, cards, enter]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
