import { createApp } from './app.js';
import { config } from './config.js';
import { db } from './db.js';
import { cards } from './catalog.js';
import { purgeExpiredSessions } from './sessions.js';
import { settleExpiredAtomic } from './game/market.js';

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`[tcg] http://localhost:${config.port}  (${config.env}, ${cards.length} cartes)`);
});

// Clôture des enchères / annonces échues, et nettoyage des sessions périmées
const timers = [
  setInterval(() => { try { settleExpiredAtomic(); } catch (e) { console.error('[market]', e); } }, 10_000),
  setInterval(() => { try { purgeExpiredSessions(); } catch (e) { console.error('[sessions]', e); } }, 60 * 60_000)
];

function shutdown() {
  timers.forEach(clearInterval);
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(1), 8000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
