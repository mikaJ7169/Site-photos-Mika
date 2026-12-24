# FOCAL Upload — Cloudflare Worker

Service sécurisé d’ajout de photos et vidéos pour **FOCAL / Mika Juge**. Le site GitHub Pages reste statique : le Worker gère OAuth, valide les fichiers et crée une branche + une pull request via l’API Git Data. Le workflow Pages existant génère ensuite les métadonnées et les dérivés après fusion.

## Architecture

```text
Navigateur (React)
  │  1. sélection locale et previews
  │  2. /auth/github/start
  ▼
GitHub OAuth ── code + state ──> Worker /auth/github/callback
  │                                  │ vérifie /user et permissions.push
  │                                  │ cookie HttpOnly chiffré AES-GCM, 8 h
  │  3. fichiers Base64 + CSRF       ▼
  └────────────────────────────> Worker /api/uploads
                                      │ blobs → arbre → commit → branche → PR
                                      ▼
                                   GitHub
                                      │ fusion manuelle
                                      ▼
                              Actions : EXIF, WebP, vidéo, Pages
```

Le token OAuth utilisateur n’est jamais envoyé au JavaScript du site, jamais écrit dans `localStorage` et jamais journalisé. Il est chiffré dans un cookie `HttpOnly; Secure; SameSite=None` en production. Le secret de chiffrement reste dans les secrets Cloudflare.

Ce montage utilise le flow **GitHub App user-to-server** : aucune clé privée GitHub App n’est nécessaire. Les permissions du token sont l’intersection des droits de l’utilisateur et de ceux de l’app, comme documenté par GitHub.

## 1. Créer et installer la GitHub App

Dans GitHub, ouvrir **Settings > Developer settings > GitHub Apps > New GitHub App** :

1. Nom suggéré : `FOCAL Upload`.
2. Homepage URL : `https://mikaj7169.github.io/Site-photos-Mika/`.
3. Callback URL : `https://<votre-worker>/auth/github/callback`, par exemple `https://focal-upload.mon-compte.workers.dev/auth/github/callback`.
4. Désactiver les webhooks : ils ne sont pas utilisés.
5. Permissions du dépôt :
   - **Contents: Read and write** ;
   - **Pull requests: Read and write** ;
   - **Metadata: Read-only** (généralement obligatoire et implicite).
6. Limiter l’installation à votre compte, créer l’app, puis l’installer **uniquement sur `mikaJ7169/Site-photos-Mika`**.
7. Récupérer le **Client ID** et générer un **Client secret**.

L’utilisateur qui se connecte doit avoir le droit de push sur le dépôt. Si l’app ou l’utilisateur n’a pas cette permission, le Worker refuse l’opération.

Documentation officielle : [génération d’un token utilisateur GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app).

## 2. Déployer le Worker

Prérequis : Node.js 22+, un compte Cloudflare et Wrangler authentifié.

```bash
npm ci
npx wrangler login
```

Dans `worker/wrangler.toml`, vérifier :

```toml
GITHUB_REPOSITORY = "mikaJ7169/Site-photos-Mika"
SITE_ORIGIN = "https://mikaj7169.github.io"
```

Déployer une première version :

```bash
npm run worker:deploy
```

Wrangler affiche l’URL du Worker. Reporter exactement cette URL dans la Callback URL de la GitHub App, puis ajouter les secrets :

```bash
npx wrangler secret put GITHUB_APP_CLIENT_ID --config worker/wrangler.toml
npx wrangler secret put GITHUB_APP_CLIENT_SECRET --config worker/wrangler.toml
npx wrangler secret put SESSION_SECRET --config worker/wrangler.toml
```

Pour `SESSION_SECRET`, générer une valeur aléatoire locale d’au moins 32 caractères, par exemple avec `openssl rand -hex 32`, puis la coller dans le prompt Wrangler. Ne la commiter ni la coller dans le site. La rotation de ce secret déconnecte toutes les sessions.

## 3. Connecter GitHub Pages au Worker

Dans **GitHub > Settings > Secrets and variables > Actions > Variables**, ajouter :

```text
VITE_UPLOAD_WORKER_URL=https://focal-upload.mon-compte.workers.dev
VITE_GITHUB_REPOSITORY_URL=https://github.com/mikaJ7169/Site-photos-Mika
```

Ces deux valeurs sont publiques. Relancer le workflow Pages. Le bouton **Ajouter** du site interrogera alors le Worker. Sans cette variable, le studio affiche volontairement un message de configuration et un lien vers le téléverseur GitHub classique.

## Sécurité appliquée

- OAuth avec `state` aléatoire à usage unique et cookie temporaire ;
- validation de `return_to` pour empêcher les redirections ouvertes ;
- session chiffrée AES-GCM avec IV aléatoire, expiration après 8 heures ;
- cookie `HttpOnly`, `Secure`, `SameSite=None` uniquement nécessaire au cross-site Pages → Worker ;
- jeton CSRF séparé, exigé sur upload et logout ;
- CORS limité à `SITE_ORIGIN`, avec credentials et preflight ;
- vérification de `permissions.push` à la connexion et à chaque upload ;
- extensions, taille déclarée, Base64 et signatures binaires contrôlés ;
- 8 fichiers maximum, 20 Mio/fichier et 70 Mio/lot par défaut ;
- noms nettoyés contre la traversal et suffixe automatique en cas de collision ;
- aucune suppression de branche ou d’original en cas d’erreur ;
- création d’une PR au lieu d’un push direct sur `main`.

Configurer également une **règle de rate limiting Cloudflare** sur `/api/uploads` et `/auth/github/*`, ainsi que des alertes sur les erreurs 5xx. Le Worker ne stocke pas de journal de fichiers ni de token.

## Routes

| Route | Rôle |
| --- | --- |
| `GET /api/health` | Santé du service |
| `GET /api/config` | Limites publiques et dépôt cible |
| `GET /auth/github/start` | Début OAuth |
| `GET /auth/github/callback` | Échange du code et création de session |
| `GET /api/session` | Login et jeton CSRF, jamais le token GitHub |
| `POST /api/logout` | Efface la session |
| `POST /api/uploads` | Valide les fichiers et crée la PR |

## Développement local

Utiliser de préférence une GitHub App de développement distincte avec callback `http://127.0.0.1:8787/auth/github/callback`.

```bash
cp worker/.dev.vars.example worker/.dev.vars
# Renseigner les identifiants locaux dans worker/.dev.vars, jamais commité.

# Terminal 1 : Worker sur 127.0.0.1:8787
npm run worker:dev

# Terminal 2 : site sur 127.0.0.1:5173
VITE_UPLOAD_WORKER_URL=http://127.0.0.1:8787 npm run dev -- --host 127.0.0.1
```

Le script `worker:dev` utilise `SameSite=Lax` et désactive `Secure` uniquement pour le développement local. La configuration déployée conserve les valeurs sécurisées par défaut.

## Limites et exploitation

- Cloudflare limite les corps de requête selon le plan ; la limite publique courante est 100 Mo. Le Base64 ajoute environ 33 % et la mémoire d’un isolate est limitée : les défauts de 20/70 Mio sont volontairement prudents.
- Pour les grosses vidéos, utiliser Git LFS ou le téléverseur GitHub natif. Une future version pourra utiliser R2 avec URLs signées pour éviter de passer les octets par le Worker.
- La session expire après 8 heures : l’utilisateur doit se reconnecter.
- Une 403 peut venir des droits utilisateur, de l’installation de l’app, du CORS ou du CSRF.
- Une erreur de callback indique généralement une URL différente entre Wrangler et la GitHub App.
- La PR doit être relue puis fusionnée manuellement. Le site ne se met à jour qu’après le workflow `main`.

Limites Cloudflare : https://developers.cloudflare.com/workers/platform/limits/

API Git Data : [blobs](https://docs.github.com/en/rest/git/blobs), [trees](https://docs.github.com/en/rest/git/trees), [commits](https://docs.github.com/en/rest/git/commits) et [pull requests](https://docs.github.com/en/rest/pulls/pulls).

## Vérifications

```bash
npm run typecheck:worker
npm run test:worker
```

Les tests couvrent les signatures, les tailles, la traversal, les collisions, AES-GCM, les cookies, OAuth, CORS, CSRF et une création de PR GitHub entièrement simulée. Aucun test n’envoie de token ou de fichier réel à GitHub.
