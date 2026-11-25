import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { config, ROOT } from './config.js';
import { HttpError } from './errors.js';
import { requireAuth } from './sessions.js';
import { authRouter } from './routes/auth.js';
import { gameRouter } from './routes/game.js';
import { shopRouter } from './routes/shop.js';
import { marketRouter } from './routes/market.js';
import { tradesRouter } from './routes/trades.js';
import { rankingRouter } from './routes/ranking.js';
import { quizRouter } from './routes/quiz.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', /^\d+$/.test(config.trustProxy) ? Number(config.trustProxy) : config.trustProxy);

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"], // styles inline posés par React / ReactBits
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        workerSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(config.cookieSecure ? { upgradeInsecureRequests: [] } : {})
      }
    },
    referrerPolicy: { policy: 'same-origin' },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-origin' }
  }));
  app.use((req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    next();
  });

  app.get('/healthz', (req, res) => res.json({ ok: true }));

  // Images des cartes : fichiers statiques uniquement (pas de listing, pas de dotfiles)
  app.use('/Image_TCG', express.static(config.imagesDir, { maxAge: '7d', index: false, dotfiles: 'ignore', fallthrough: false }));

  app.get('/logo_carte.png', (req, res) => res.sendFile(path.join(ROOT, 'logo_carte.png'), { maxAge: '7d' }));

  // ----------------------------- API -----------------------------
  const api = express.Router();
  api.use(rateLimit({ windowMs: 60_000, limit: config.limits.api, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { error: 'Trop de requêtes. Ralentissez un peu.' } }));
  api.use(express.json({ limit: '10kb', strict: true }));
  api.use(cookieParser());

  // Protection CSRF, en plus de SameSite=Lax : les écritures doivent venir de notre propre origine
  // et être en JSON (un formulaire ou une requête cross-site ne peut ni l'un ni l'autre).
  api.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (origin) {
      let ok = config.allowedOrigins.includes(origin);
      try { ok ||= new URL(origin).host === req.get('host'); } catch { ok = false; }
      if (!ok) return next(new HttpError(403, 'Origine non autorisée.'));
    } else if (req.get('sec-fetch-site') === 'cross-site') {
      return next(new HttpError(403, 'Origine non autorisée.'));
    }
    if (!req.is('application/json')) return next(new HttpError(415, 'Content-Type: application/json requis.'));
    next();
  });

  api.use(authRouter);
  api.use(requireAuth);
  api.use(gameRouter, shopRouter, marketRouter, tradesRouter, rankingRouter, quizRouter);
  api.use((req, res, next) => next(new HttpError(404, 'Route introuvable.')));
  app.use('/api', api);
  app.use('/api', (err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON invalide.' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Requête trop volumineuse.' });
    console.error('[erreur]', err);
    res.status(500).json({ error: 'Erreur interne.' }); // jamais de stack ni de détail au client
  });

  // ------------------- Front React (build Vite) -------------------
  if (fs.existsSync(config.clientDist)) {
    app.use('/assets', express.static(path.join(config.clientDist, 'assets'), { maxAge: '1y', immutable: true, fallthrough: false }));
    app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
    app.get('*', (req, res) => {
      // Repli SPA uniquement pour les routes de page : un chemin « de fichier » ou un dotfile inexistant = 404 net
      if (path.extname(req.path) || req.path.split('/').some(seg => seg.startsWith('.'))) {
        return res.status(404).type('text/plain').send('Introuvable');
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(config.clientDist, 'index.html'));
    });
  }
  return app;
}
