import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../..');

const env = process.env.NODE_ENV || 'development';
const isProd = env === 'production';

export const config = {
  env,
  isProd,
  port: Number(process.env.PORT) || 3000,
  dbPath: process.env.DB_PATH || path.join(ROOT, 'server/data/tcg.db'),
  cardsFile: path.join(ROOT, 'data/cards.json'),
  quizFile: path.join(ROOT, 'server/data/quiz.json'),
  imagesDir: path.join(ROOT, 'Image_TCG'),
  clientDist: path.join(ROOT, 'client/dist'),
  // Derrière un proxy (Render, Railway, Fly…) : 1 saut de confiance
  trustProxy: process.env.TRUST_PROXY ?? (isProd ? '1' : '0'),
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : isProd,
  // Plafonds de débit (par IP) — surchargeables, utile pour les tests
  limits: {
    api: Number(process.env.RATE_LIMIT_API) || 300,          // requêtes / minute
    login: Number(process.env.RATE_LIMIT_LOGIN) || 10,        // échecs / 15 min
    register: Number(process.env.RATE_LIMIT_REGISTER) || 5    // créations / heure
  },
  sessionDays: 7,
  maxSessionsPerUser: 5,
  // Origines supplémentaires autorisées pour les requêtes d'écriture (rare)
  // En dev, le proxy Vite réécrit l'en-tête Host : on autorise son origine. Jamais en production.
  allowedOrigins: [
    ...(isProd ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173']),
    ...(process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)
  ]
};
