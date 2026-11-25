import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Home from './pages/Home.jsx';
import Codex from './pages/Codex.jsx';
import Collection from './pages/Collection.jsx';
import Shop from './pages/Shop.jsx';
import Market from './pages/Market.jsx';
import Trades from './pages/Trades.jsx';
import Ranking from './pages/Ranking.jsx';

export default function App() {
  const { profile, loading } = useAuth();
  if (loading) return <div className="splash">Chargement…</div>;
  if (!profile) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="codex" element={<Codex />} />
        <Route path="collection" element={<Collection />} />
        <Route path="shop" element={<Shop />} />
        <Route path="market" element={<Market />} />
        <Route path="trades" element={<Trades />} />
        <Route path="ranking" element={<Ranking />} />
        <Route path="login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
