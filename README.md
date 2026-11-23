# TCG L2 Info — site web statique

Jeu de cartes à collectionner (boosters, boutique, marché, échanges, classement, quiz RAM)
qui tourne **entièrement dans le navigateur**, sans serveur.

## Fonctionnement

- `js/api.js` émule l'ancien serveur Node/Express : il intercepte les `fetch('/api/...')`
  et exécute la logique en local.
- Comptes, collections, marché et échanges sont stockés dans le `localStorage` du navigateur
  (mots de passe hachés en SHA-256).
- Les cartes viennent de `data/cards.json`, les images de `Image_TCG/cards/`.
- Tous les chemins sont relatifs : le site marche à la racine d'un domaine **ou** dans un sous-dossier.

> Limite : les données sont propres à chaque navigateur. Le marché, les échanges et le
> classement ne regroupent donc que les comptes créés sur le même navigateur.

Outils de sauvegarde (console du navigateur) :
`TCG.exportSave()`, `TCG.importSave(file)`, `TCG.reset()`.

## Mise en ligne (GitHub Pages)

1. Créer le repository sur GitHub et y pousser ce dossier (branche `main`).
2. Sur GitHub : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
3. Chaque `git push` sur `main` redéploie le site automatiquement
   (workflow `.github/workflows/pages.yml`).
4. Le site est disponible sur `https://<utilisateur>.github.io/<nom-du-repo>/`.

## Lancer en local

```bash
python3 -m http.server 3000
# puis http://localhost:3000  (ne pas ouvrir les fichiers en double-clic)
```

## Ajouter des cartes

Avec Node installé : `node watcher.js` surveille `Image_TCG/cards/` et ajoute chaque nouvelle
image dans `data/cards.json` (rareté et stats tirées au hasard). Puis `git add . && git commit && git push`.

## Organisation

- `*.html` : pages — `css/` : styles — `js/api.js` : API émulée
- `data/cards.json` : cartes — `Image_TCG/cards/` : images
- `watcher.js` : outil local facultatif (non publié)
- `.github/workflows/pages.yml` : déploiement automatique

## À implémenter

- Vitrine pour exhiber ses meilleures cartes
- Système d'évolution des cartes
- Son à la révélation d'une carte (idée de Jorlui)
- Animation selon la rareté (idée de Philéas)
