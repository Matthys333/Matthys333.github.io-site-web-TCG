# TCG L2 Info

Jeu de cartes à collectionner de la promo : boosters, boutique, marché aux enchères, échanges, Memory RAM, classement.

**Architecture** : serveur **Node/Express + SQLite** (toute la logique de jeu) + front **React/Vite** avec les composants **[ReactBits](https://reactbits.dev)**.
Un seul service sert l'API, le front et les images : une seule origine (cookies, CSP et CSRF simples).

```
server/   API Express, SQLite, sessions, logique de jeu, tests
client/   Appli React (Vite) + src/reactbits/ (composants ReactBits)
data/     cards.json — catalogue des cartes (lu par le serveur uniquement)
Image_TCG/  images des cartes
tools/    watcher.js (génération de cards.json), check-cards.js
```

## Développement
```bash
npm install
npm run dev          # API sur :3000, front sur http://localhost:5173
npm test             # tests serveur + parcours complet de l'interface (jsdom)
npm run check:cards  # vérifie cards.json et les images
```

## Production
```bash
npm install && npm run build
NODE_ENV=production DB_PATH=/data/tcg.db node server/src/index.js
```
ou via Docker (`Dockerfile`) / Render (`render.yaml`). **GitHub Pages ne peut pas héberger ce projet** (pas de serveur) :
désactiver Pages dans *Settings → Pages*. Hébergeurs adaptés : Render, Railway, Fly.io, un VPS.
La base SQLite doit être sur un **volume persistant** (`DB_PATH`) et sauvegardée.

## Ajouter un composant ReactBits
Copier `src/content/<Catégorie>/<Nom>/` du dépôt [react-bits](https://github.com/DavidHDev/react-bits) dans `client/src/reactbits/`
(variante JS + CSS), ou : `npx shadcn@latest add @react-bits/<Nom>-JS-CSS` depuis `client/`. Licence : MIT + Commons Clause.

## Memory RAM (gagner de la RAM)
Le joueur retourne des cartes **Vulgaris qu'il possède** : chacune est doublée pour la partie (une carte = une paire).
- **Gain** : trouver une paire rapporte la valeur de cette paire. **Gain maximum d'une partie** = somme des valeurs de toutes ses paires.
- **Erreur** : on perd la valeur de la paire de la **première** carte retournée, sans jamais descendre sous 0 pour la partie (le gain net ne peut pas être négatif).
- **Valeur d'une paire** : champ `memoryRam` (entier ≥ 0) de la carte dans `data/cards.json`. `npm run memory:init [valeur]` crée le champ sur toutes les Vulgaris qui n'en ont pas (sans rien écraser) ; `npm run check:cards` signale celles qui n'en ont pas (valeur par défaut utilisée).
- **Réglages** : `MEMORY` dans `server/src/game/constants.js` (`minPairs`, `dailyRamCap`, `defaultPairRam`).
- La grille est mélangée et conservée **côté serveur** ; le navigateur ne voit une carte qu'une fois retournée.

## Ajouter des cartes
Déposer l'image dans `Image_TCG/cards/`, lancer `node tools/watcher.js` (ou éditer `data/cards.json`), puis `npm run check:cards`.

## Sécurité
Voir [SECURITY.md](SECURITY.md).

## Migration depuis l'ancienne version (site statique)
Supprimer les anciens fichiers : `404.html codex.html collection.html index.html login.html market.html ranking.html shop.html trades.html css/ js/ watcher.js`.
Les anciens comptes (stockés dans le `localStorage` de chaque navigateur) ne sont pas migrables : il faut se réinscrire.
