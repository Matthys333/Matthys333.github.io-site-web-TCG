# Sécurité

## Modèle
Le navigateur n'est **jamais** digne de confiance : il n'envoie que des intentions (« ouvrir un booster », « acheter le pack pro »).
Le serveur décide de tout : prix, stock de boosters, tirages (CSPRNG), résultats du Memory, propriété des cartes, enchères.

## Mesures en place
| Risque | Protection |
|---|---|
| Mots de passe | scrypt (N=2¹⁵, r=8, p=3), sel aléatoire, comparaison à temps constant, hash factice si le compte n'existe pas |
| Sessions | jeton aléatoire 256 bits ; seul son SHA-256 est stocké ; cookie `HttpOnly; Secure; SameSite=Lax` (`__Host-sid`) ; 7 jours glissants ; 5 sessions max/compte |
| Force brute | 10 échecs de connexion / 15 min / IP, 5 inscriptions / h / IP, 300 requêtes / min / IP |
| CSRF | SameSite + contrôle de l'en-tête `Origin` + `Content-Type: application/json` obligatoire |
| XSS | React échappe tout ; pseudo limité à `[A-Za-z0-9_-]{3,20}` ; CSP `script-src 'self'` (aucun script inline) |
| Injection SQL | requêtes préparées uniquement (better-sqlite3) ; entrées validées avec zod |
| Triche | prix, probabilités, tirages et résultats du Memory calculés côté serveur ; la grille du Memory ne quitte jamais le serveur (une carte n'est révélée qu'au retournement) ; transactions atomiques ; plafond quotidien de RAM gagnée au Memory |
| Clic-jacking / MIME | `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, HSTS en production |
| Fuite de fichiers | seuls `/Image_TCG`, `/assets` et le build du front sont servis ; `data/`, `server/`, dotfiles → 404 |
| Dépendances | `npm audit` en CI, Dependabot hebdomadaire |

## Limites connues
- **Pas de réinitialisation de mot de passe** (pas d'e-mail) : un mot de passe perdu = compte perdu.
- Pas de 2FA. L'identifiant existe-t-il ? La page d'inscription le révèle (acceptable pour un jeu de promo).
- SQLite : **une seule instance** du serveur (pas de mise à l'échelle horizontale) ; sauvegarder `DB_PATH` régulièrement.
- Le signalement « tu as quitté l'onglet » vient du navigateur : c'est de la dissuasion, pas une preuve.
- `style-src 'unsafe-inline'` est conservé pour les styles posés par React/ReactBits.

## Signaler une faille
Ouvrir un « Security advisory » privé sur le dépôt GitHub plutôt qu'une issue publique.
