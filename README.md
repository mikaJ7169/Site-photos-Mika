# FOCAL / Mika Juge

Portfolio statique de photographies et de vidéos, construit avec Vite, React et TypeScript strict. Le site est publié sur GitHub Pages à l’adresse prévue : **https://mikaj7169.github.io/Site-photos-Mika/**.

## Nom retenu

Trois pistes courtes ont été étudiées :

- **LUMEN** : la lumière et la sensibilité des images ;
- **FOCAL** : l’objectif, la précision du cadrage et le langage des interfaces photo ;
- **CADRE** : la composition et le regard photographique.

**FOCAL** est retenu. Il est court, international, directement lié à la photographie et cohérent avec une direction artistique fondée sur la précision plutôt que sur les effets décoratifs. Il est toujours affiché avec son auteur sous la forme **FOCAL / Mika Juge**.

## Fonctionnalités

- accueil cinématographique avec média à la une et accès rapides ;
- galerie justifiée éditoriale, chronologie année/mois/jour et classement pays/région/ville ;
- aperçus vidéo muets au survol ou au focus, jamais de son automatique ;
- carte Leaflet/OpenStreetMap chargée uniquement lorsque cette vue est ouverte ;
- filtres combinables par type, année, mois et lieu, recherche instantanée et tris par date, lieu ou ajout récent ;
- visionneuse immersive avec fond flouté, filmstrip, navigation clavier et gestes tactiles, informations escamotables et téléchargement de l’original ;
- studio d’ajout drag & drop avec previews, OAuth GitHub App et création de pull request par Cloudflare Worker ;
- diaporama photo de cinq secondes par image, sans lecture automatique des vidéos ni son automatique ;
- images WebP responsives, posters vidéo, version MP4/H.264/AAC avec `faststart`, lazy loading et squelettes de chargement ;
- contrastes, libellés, focus visible, piège de focus dans la visionneuse et respect de `prefers-reduced-motion` ;
- manifeste généré sans coordonnées GPS précises, sans numéro de série et sans chemin de dossier source.

## Architecture

```text
media/
  originals/                 Originaux ajoutés par Mika, dans n’importe quel dossier
  exclude.txt               Exclusions privées par glob
  captions.txt              Titres et descriptions éditoriaux optionnels
scripts/
  generate-media.mjs        EXIF/XMP, GPS, géocodage, dérivés et manifeste
  lib/metadata.mjs          Fonctions pures testées
src/
  components/               Interface React réutilisable
  lib/                      Filtres, tris, formats et accès aux ressources
  types.ts                  Contrats TypeScript stricts
public/generated/           Production locale ignorée par Git :
  manifest.json             Manifeste consommé par le client
  files/                    WebP responsives, posters et MP4 de diffusion
  originals/                Copies téléchargeables des originaux locaux
  og-image.jpg              Image Open Graph générée
worker/
  src/                      OAuth, sessions chiffrées, validation et API GitHub
  tests/                    Tests unitaires et création de PR simulée
  wrangler.toml             Configuration Cloudflare non secrète
  README.md                 Installation GitHub App et Cloudflare
.github/workflows/
  deploy-pages.yml          Tests, génération, build et déploiement Pages
```

La structure des dossiers dans `media/originals/` sert uniquement au rangement local. Elle ne détermine ni les groupes ni les filtres du site. L’identifiant public d’un média est un hash de son chemin, et ses dérivés portent ce hash plutôt que son nom de dossier.

À chaque build, le script parcourt récursivement les originaux, lit ExifTool, extrait les métadonnées, géocode les coordonnées arrondies, génère les dérivés manquants puis écrit le manifeste. Le client ne reçoit que les champs nécessaires à l’affichage.

## Ajouter une photo ou une vidéo

1. Déposer le fichier dans `media/originals/`, à la racine ou dans n’importe quel sous-dossier. Aucun renommage n’est nécessaire.
2. Vérifier éventuellement `media/exclude.txt` si le fichier est privé.
3. Ajouter, committer et pousser sur `main` :

```bash
git add media/originals media/exclude.txt
git commit -m "Ajoute de nouveaux médias"
git push origin main
```

Le push déclenche le workflow. L’extraction, le géocodage, les dérivés, les tests, le build et le déploiement sont ensuite automatiques. Aucun JSON de classement, dossier de présentation ou balise de date/lieu n’est à remplir.

Formats reconnus :

- photos : JPG/JPEG, PNG, WebP, AVIF, TIFF, HEIC/HEIF ;
- vidéos : MP4, MOV, M4V, WebM, OGV, AVI, MKV.

Les fichiers étrangers au portfolio sont ignorés. Les formats média reconnus mais non pris en charge (CR2, CR3, NEF, ARW, DNG, PSD, WMV, FLV) provoquent un échec explicite plutôt qu’une publication incomplète. Un fichier corrompu ou illisible fait également échouer le build avec son nom dans le journal.

### Exclure des fichiers privés

`media/exclude.txt` accepte un motif glob par ligne. Les lignes vides et celles commençant par `#` sont ignorées.

```text
prive/**
*.nef
famille/visible-seulement-en-local.jpg
```

Les fichiers et dossiers dont un segment commence par `.` sont toujours exclus. Les dérivés obsolètes sont supprimés du dossier généré après une génération réussie afin qu’un média désormais exclu ne reste pas publié.

## Dates, lieux et métadonnées

La date suit l’ordre `DateTimeOriginal`, `CreateDate`, `MediaCreateDate`, `TrackCreateDate`, puis `CreationDate`. Les dates EXIF et XMP courantes sont normalisées sans inventer de fuseau horaire. Une date absente ou invalide donne **Date inconnue**.

La date d’ajout utilisée pour le tri « Ajout récent » provient du premier commit Git du fichier. Elle reste `null` pour un fichier local pas encore commité et ce fichier est alors placé après les médias datés.

Les dimensions, la durée, le format et l’orientation sont lus avec ExifTool et ffprobe. Seules des informations techniques utiles (appareil, objectif, ISO, focale, ouverture, exposition) sont exposées. Les numéros de série et les métadonnées non nécessaires sont exclus.

## Géocodage inverse

Le service par défaut est **Nominatim / OpenStreetMap** :

```text
https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&addressdetails=1
```

Pour chaque couple GPS, les coordonnées sont arrondies à deux décimales (environ 1 km) avant la requête et avant toute exposition publique. La réponse conserve seulement ville, région/État et pays. L’adresse exacte n’est jamais écrite dans le manifeste. Si le service ne fournit pas de lieu exploitable, ou s’il est indisponible, le média reste géolocalisé approximativement sur la carte mais est classé **Lieu inconnu**. Aucune ville n’est inventée.

Le cache local est `.cache/geocoding.json`, ignoré par Git et restauré par `actions/cache` en CI. Il ne contient que des clés arrondies et des lieux. Les requêtes sont séquentielles, espacées d’au moins 1,1 seconde et expirent après 12 secondes. Une erreur réseau est journalisée sans faire échouer le déploiement.

Configuration dans **Settings > Secrets and variables > Actions** :

| Variable ou secret | Rôle |
| --- | --- |
| `GEOCODING_EMAIL` (secret) | Contact transmis à Nominatim ; recommandé par sa politique d’utilisation. Utilisé uniquement par le script Node en CI. |
| `GEOCODING_USER_AGENT` (variable) | User-Agent explicite, idéalement avec l’URL du dépôt ou un contact. |
| `GEOCODING_ENDPOINT` (variable) | URL compatible Nominatim pour un service auto-hébergé. |
| `GEOCODING_DISABLED` (variable) | `1` pour désactiver les requêtes ; les lieux non cachés deviennent inconnus. |

Limites : le service public Nominatim impose une utilisation légère, au maximum une requête par seconde, et ne garantit pas la disponibilité ou la couverture. Pour un volume important, configurer une instance auto-hébergée et respecter les licences OpenStreetMap/ODbL. Le cache évite les requêtes répétées mais n’est pas partagé entre les machines locales.

La carte utilise par défaut les tuiles publiques OpenStreetMap, ce qui implique une requête externe lors de l’ouverture de cette vue. `VITE_MAP_TILE_URL` permet de les remplacer. Conserver l’attribution OpenStreetMap et vérifier les conditions du fournisseur choisi.

## Originaux et stockage volumineux

Les originaux sont seulement lus. Les traitements écrivent dans `public/generated/` ou `.cache/`, jamais dans `media/originals/`. Le test d’intégration compare les empreintes SHA-256 avant/après et contrôle la copie téléchargeable.

Par défaut, les originaux restent dans Git et sont copiés dans l’artefact Pages :

- 90 Mio maximum par fichier (`MAX_ORIGINAL_BYTES`) ;
- 450 Mio maximum au total (`MAX_TOTAL_ORIGINAL_BYTES`).

GitHub refuse les fichiers de plus de 100 Mio. Ces limites protègent aussi la taille de l’artefact Pages. Au-delà, le build échoue avec un message clair au lieu de recompresser ou de supprimer silencieusement l’original. Les variables Actions du même nom permettent d’ajuster les seuils.

### Solution configurée pour les gros fichiers : Git LFS

Git LFS permet de conserver l’original intact hors du stockage Git ordinaire tout en laissant la CI le lire pour produire les dérivés.

Installation unique pour de nouveaux gros fichiers :

```bash
git lfs install
git lfs track "media/originals/**/*.mov"
git lfs track "media/originals/**/*.mp4"
git add .gitattributes
```

Ajouter d’autres patterns pour les formats concernés, puis committer `.gitattributes` avec les originaux. Ne pas exécuter une migration d’historique LFS sur des fichiers existants sans sauvegarder et valider séparément ses effets.

Dans les variables Actions, définir pour ce dépôt public :

```text
ORIGINALS_BASE_URL=https://media.githubusercontent.com/media/mikaJ7169/Site-photos-Mika/main/media/originals
```

Le workflow utilise déjà `actions/checkout` avec `lfs: true`. Lorsque `ORIGINALS_BASE_URL` est défini, le manifeste pointe vers l’original externe et aucune copie originale n’est incluse dans Pages. Les chemins relatifs sous `media/originals/` doivent être conservés dans le stockage externe ; ils sont encodés dans l’URL.

Limites de cette option : le dépôt doit être public pour ces URLs `media.githubusercontent.com`, le compte GitHub doit disposer du stockage et de la bande passante LFS suffisants, et les liens d’une prévisualisation de PR peuvent pointer vers `main` avant que le fichier n’y soit fusionné.

Un bucket S3/Cloudflare R2 public peut également fournir `ORIGINALS_BASE_URL`. Ce paramètre ne téléverse rien et ne télécharge rien : les originaux doivent rester disponibles pendant le build, par exemple via Git LFS, pour permettre l’extraction et les dérivés. Une synchronisation S3 automatique supplémentaire n’est pas incluse.

Aucun secret n’est placé dans le bundle. `ORIGINALS_BASE_URL` et `VITE_MAP_TILE_URL` sont des URLs publiques ; seul `GEOCODING_EMAIL` est traité comme secret et n’est lu que pendant le build Node.

## Développement local

Prérequis : Node.js 22+, ExifTool, FFmpeg/ffprobe et ImageMagick. Sharp gère la plupart des images ; ImageMagick sert de repli pour certains HEIC/TIFF.

```bash
# Debian / Ubuntu
sudo apt-get install libimage-exiftool-perl ffmpeg imagemagick

# macOS
brew install exiftool ffmpeg imagemagick

npm ci
npm run dev
```

Commandes disponibles :

```bash
npm run media:generate   # métadonnées + dérivés + manifeste
npm run media:metadata   # métadonnées + manifeste seulement, sans dérivés
npm run dev              # génération puis serveur Vite
npm run build            # génération, typecheck et build de production
npm run preview          # prévisualisation du build
npm test                 # tests Node, intégration réelle et tests Vitest
npm run typecheck        # TypeScript strict sans émission
npm run lint             # ESLint
npm run test:worker      # tests du service d’upload
npm run typecheck:worker # TypeScript strict du Worker
npm run worker:dev       # Worker local sur 127.0.0.1:8787
npm run worker:deploy    # déploiement Cloudflare après configuration
```

Pour forcer la régénération des dérivés : `npm run media:generate -- --force`.

Le build local utilise les mêmes commandes que la CI. Pour reproduire l’URL de projet :

```bash
BASE_PATH=/Site-photos-Mika/ \
SITE_URL=https://mikaj7169.github.io/Site-photos-Mika/ \
npm run build
BASE_PATH=/Site-photos-Mika/ \
SITE_URL=https://mikaj7169.github.io/Site-photos-Mika/ \
npm run preview
```

`BASE_PATH` et `SITE_URL` sont sinon déduits de `GITHUB_REPOSITORY` en CI. En local, la base par défaut est `/`. Pour prévisualiser un build avec préfixe, passer les mêmes variables à `npm run preview` et à `npm run build`.

## Déploiement GitHub Pages

Dans **Settings > Pages**, choisir **Source: GitHub Actions**. Le workflow fourni :

1. récupère tout l’historique Git et les fichiers LFS ;
2. installe Node 22, ExifTool, FFmpeg et ImageMagick ;
3. restaure les caches de dérivés et de géocodage ;
4. exécute `npm ci`, le lint, le typecheck et tous les tests ;
5. détecte et traite tous les médias à chaque build ;
6. configure le chemin de base avec `actions/configure-pages` ;
7. compile, téléverse l’artefact avec `actions/upload-pages-artifact` ;
8. déploie avec `actions/deploy-pages` après un push sur `main` ou un déclenchement manuel.

Les pull requests sont testées et compilées mais ne déploient pas. Les permissions sont séparées : `contents: read` pour le build, `pages: write` et `id-token: write` uniquement pour le déploiement. Le groupe de concurrence `pages` évite les déploiements parallèles. Toute erreur de média ou de build arrête le workflow avant publication.

## Tests

- `tests/metadata.test.mjs` : dates EXIF/XMP valides/invalides, GPS absents/invalides et références hémisphériques, arrondis, orientation, formats non pris en charge, exclusions et manifeste avec valeurs inconnues ;
- `tests/integration.test.mjs` : vrais JPEG/PNG/MOV, ExifTool, ffprobe, FFmpeg, sharp, géocodage simulé sur `127.0.0.1`, cache, dérivés, exclusion, empreintes des originaux et échecs corrompu/non pris en charge ;
- `tests/media.test.ts` : filtres combinés, recherche sans accents, dates/lieux inconnus, tris et formatage ;
- `tests/justified.test.ts` et `tests/upload.test.ts` : calcul des rangées, Base64 et formats de taille ;
- `worker/tests/` : validation des fichiers, AES-GCM, cookies, OAuth, CORS, CSRF et création de PR GitHub simulée.

Les tests d’intégration créent uniquement des répertoires temporaires et un serveur mock en loopback. Ils ne contactent pas Nominatim et ne modifient pas les vrais médias du dépôt.

## Limites connues et actions manuelles

- Le studio d’ajout nécessite le déploiement manuel du Worker et la création de la GitHub App documentés dans `worker/README.md`. Sans `VITE_UPLOAD_WORKER_URL`, il affiche un message de configuration et le téléverseur GitHub classique reste disponible.
- Chaque upload crée une branche et une pull request : une relecture et une fusion dans `main` restent nécessaires avant la génération et la publication des dérivés.
- La lecture HEIC/TIFF dépend des codecs sharp/ImageMagick de la machine. Une erreur de codec arrête clairement le build ; il faut alors installer le délégué approprié ou fournir une copie dans un format pris en charge, sans écraser l’original.
- L’encodage de très nombreuses vidéos peut être long. Les dérivés inchangés sont mis en cache par empreinte du contenu et du script.
- Le géocodage public peut être indisponible ou imprécis ; dans ce cas le classement « Lieu inconnu » est volontaire.
- Le stockage externe S3/R2 nécessite une synchronisation supplémentaire non fournie. Git LFS est le chemin complet documenté et câblé dans le workflow.
- Si le dépôt est renommé ou publié sur un autre domaine, mettre à jour `public/sitemap.xml` et les URLs publiques configurées.

## Titres éditoriaux optionnels

Les noms de fichiers purement automatiques sont affichés sobrement comme « Sans titre ». Pour donner une intention éditoriale sans renommer les originaux, compléter si souhaité `media/captions.txt` :

```text
1000075011.jpg | Appel de la forêt | Brume matinale entre les sapins
sequence.mov | Marée basse | Une vidéo de douze secondes sur le littoral
```

Le format est `nom-du-fichier | titre | description`. Les lignes `#` sont ignorées et ce fichier reste totalement optionnel : dates, lieux et classement demeurent automatiques.

## Ajout depuis le site

Le bouton **Ajouter** ouvre un studio avec drag & drop, previews locales, limites de taille, connexion GitHub et suivi de la pull request. L’architecture retenue est :

1. le site statique transmet les fichiers en HTTPS au Cloudflare Worker ;
2. la GitHub App authentifie l’utilisateur et le Worker vérifie son droit de push ;
3. le token reste dans un cookie HttpOnly chiffré AES-GCM, avec protection CSRF et CORS strict ;
4. le Worker crée les blobs, l’arbre, le commit, une branche et une PR sans écraser les originaux ;
5. après relecture et fusion, le workflow existant génère les métadonnées et dérivés puis redéploie Pages.

L’installation complète — GitHub App, secrets Cloudflare, variable `VITE_UPLOAD_WORKER_URL`, développement local, limites et dépannages — est dans **[`worker/README.md`](worker/README.md)**. Aucune clé secrète n’est incluse dans le bundle. Tant que le Worker n’est pas configuré, le studio propose explicitement le téléverseur natif GitHub.
