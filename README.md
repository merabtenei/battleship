# Bataille navale en ligne

Jeu de bataille navale pour deux joueurs, en temps réel : front **React + Vite + TypeScript + Tailwind**, backend **Appwrite 1.9.0 auto-hébergé** (`https://xaw.gouraya.app`), API **TablesDB**, Realtime et Functions Node.

- Sessions **anonymes** uniquement : aucun compte, aucun mot de passe.
- Toute écriture passe par des **functions** qui font autorité. Le client ne peut rien écrire en base.
- Le plateau adverse n'est **jamais** lisible (ni par l'API, ni par Realtime) avant la fin de la partie.

```
/
├── appwrite.config.json   source de vérité Appwrite (base, tables, index, functions, site)
├── shared/                logique de jeu pure (types, règles, validation) + tests Vitest
├── functions/
│   ├── lib/               socle commun : HTTP, auth, limite de débit, transactions
│   ├── create-game/  join-game/  place-ships/  fire-shot/  forfeit-game/
│   ├── rematch/           (optionnel) revanche
│   ├── cleanup/           (optionnel) cron horaire de nettoyage
│   └── build.mjs          bundle esbuild → <function>/dist/main.js
├── web/                   application React (Vite)
├── tests/e2e/             test d'intégration contre l'instance réelle (deux sessions anonymes + triches)
└── README.md
```

---

## Démarrage rapide

Prérequis : Node ≥ 20 et la CLI Appwrite (`npm i -g appwrite-cli`, version 28.x testée).

```bash
npm install                      # installe la racine et le workspace web/
cp web/.env.example web/.env     # puis renseigner VITE_APPWRITE_PROJECT_ID=battleship
npm run dev                      # http://localhost:5173
```

Pour jouer seul en local, ouvrez le second joueur dans une **fenêtre privée** ou un autre navigateur. Deux onglets du même navigateur partagent la même session anonyme, donc le même joueur.

### Scripts npm (racine)

| Script             | Rôle                                                                        |
| ------------------ | --------------------------------------------------------------------------- |
| `dev`              | serveur Vite du front                                                       |
| `build`            | typecheck (shared, functions, web) + bundles des functions + build du front |
| `test`             | tests unitaires Vitest (`shared/`)                                          |
| `test:e2e`         | test d'intégration contre l'instance (functions déployées)                  |
| `lint` / `format`  | ESLint / Prettier                                                           |
| `deploy:db`        | `appwrite push tables` : base, tables, colonnes, index                      |
| `deploy:functions` | bundle esbuild puis `appwrite push functions`                               |
| `deploy:site`      | build du front puis `appwrite push sites`                                   |
| `deploy:all`       | les trois ci-dessus                                                         |

---

## Étapes manuelles dans la console Appwrite

1. **Auth > Settings > Anonymous** : activer la méthode (déjà active sur `battleship`).
2. **Overview > Platforms > Add platform > Web** : ajouter le hostname du front pour le CORS.
   - `localhost` est déjà accepté (vérifié).
   - Ajouter le domaine de production si vous hébergez le front ailleurs qu'Appwrite Sites. Les domaines Appwrite Sites sont acceptés automatiquement (vérifié).
3. **Runtimes** (`_APP_FUNCTIONS_RUNTIMES` dans le `.env` du serveur) : seuls `node-16.0` et `node-21.0` sont actifs sur l'instance, les functions utilisent donc `node-21.0`. Pour passer à Node 22, ajoutez `node-22` à cette variable, redémarrez Appwrite, remplacez `node-21.0` par `node-22` dans `appwrite.config.json`, puis lancez `npm run deploy:functions`.
4. **CLI** :
   ```bash
   appwrite login --endpoint https://xaw.gouraya.app/v1
   appwrite client --project-id battleship
   npm run deploy:db          # = appwrite push tables --all --force
   npm run deploy:functions   # = build + appwrite push functions --all --force
   npm run deploy:site        # optionnel
   ```
5. **Appwrite Sites (optionnel)** : le site `battleship-web` est déployé, mais son domaine généré (`<id>.sites.xaw.gouraya.app`) **ne résout pas**, car le wildcard DNS `*.sites.xaw.gouraya.app` n'existe pas sur l'instance. Deux solutions :
   - créer l'enregistrement DNS wildcard et son certificat TLS (variable serveur `_APP_DOMAIN_SITES`) ;
   - ou associer un domaine personnalisé au site dans **Sites > battleship-web > Domains**.

   Hébergement ailleurs : voir [Déploiement Docker derrière nginx](#déploiement-docker-derrière-nginx), ou `npm --workspace web run build` pour un site statique dans `web/dist/`. Configurez alors le serveur pour renvoyer `index.html` sur toute route inconnue (routage SPA), puis déclarez le domaine comme plateforme Web (étape 2).

> `appwrite push settings` n'est **pas** utilisable avec cette combinaison : la CLI 28 appelle des routes de projet absentes du serveur 1.9.0 (`Route not found`). Les réglages d'auth se font donc dans la console.

---

## Déploiement Docker derrière nginx

Le conteneur ne sert que le **front**. Le backend reste l'instance Appwrite existante, et les functions et la base se déploient toujours avec `npm run deploy:functions` / `deploy:db`.

```
navigateur ──HTTPS──▶ votre nginx (réseau « proxy ») ──HTTP──▶ battleship-web:8080 (nginx, fichiers statiques)
     └────────── API + temps réel (wss) ──────────▶ https://xaw.gouraya.app  (directement, sans passer par votre nginx)
```

| Fichier                                | Rôle                                                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docker-compose.yml`                   | service `web` (conteneur `battleship-web`), réseau externe `proxy`, aucun port publié                                                                         |
| `web/Dockerfile`                       | build Vite dans `node:22-alpine`, puis `nginxinc/nginx-unprivileged:1.28-alpine` (utilisateur non root, port 8080)                                            |
| `web/nginx/default.conf.template`      | fallback SPA (`/game/:id` → `index.html`), cache immuable sur `/assets/`, `index.html` jamais mis en cache, gzip, `/healthz`, IP réelle via `X-Forwarded-For` |
| `web/nginx/security-headers.conf`      | CSP (connexions limitées au site et à l'hôte Appwrite en `https`/`wss`), `nosniff`, `DENY` en iframe, `Referrer-Policy`, `Permissions-Policy`                 |
| `deploy/nginx/battleship.conf.example` | exemple de `server` pour **votre** nginx : HTTP → HTTPS, HSTS, `proxy_pass` vers `battleship-web:8080`                                                        |

**Mise en route**

1. Le réseau doit exister : `docker network create proxy`, si ce n'est pas déjà le cas.
2. Optionnel : créer un fichier `.env` à la racine pour changer d'instance Appwrite ou de projet. Les valeurs par défaut sont celles de ce projet.
   ```
   VITE_APPWRITE_ENDPOINT=https://xaw.gouraya.app/v1
   VITE_APPWRITE_PROJECT_ID=battleship
   VITE_APPWRITE_DATABASE_ID=battleship
   APPWRITE_HOST=xaw.gouraya.app      # hôte de l'endpoint, autorisé par la CSP
   ```
   Les variables `VITE_*` sont figées dans le bundle **au build**. Après un changement, relancer `docker compose up -d --build`.
3. `npm run docker:up` (ou `docker compose up -d --build`). Le conteneur devient `healthy` quand `/healthz` répond.
4. Dans votre nginx, ajoutez le bloc `server` de `deploy/nginx/battleship.conf.example` (domaine et certificats à adapter), puis `nginx -t && nginx -s reload`.
   - Le `resolver 127.0.0.11` de l'exemple permet à votre nginx de démarrer même si le conteneur est arrêté.
   - Aucune configuration WebSocket n'est nécessaire.
5. **Console Appwrite → Platforms → Add platform → Web** : ajouter le domaine public (ex. `bataille.example.com`). Sans cela, Appwrite refuse les requêtes (`Invalid Origin`).
6. Servez le site en **HTTPS** : les boutons Copier et Partager et le partage natif sur téléphone ne fonctionnent que sur une origine sécurisée.

Mise à jour du front : `git pull`, puis `npm run docker:up`. Logs : `npm run docker:logs`.

Vérifié sans Docker sur la machine de développement :

- l'étape de build de l'image, reproduite dans un dossier vierge avec `npm ci` puis le build ;
- les règles du nginx interne (fallback SPA, 404 sur un asset absent, en-têtes), reproduites par un serveur de test. Une partie y a été jouée dans Chrome avec la **même CSP**, sans aucune violation : temps réel, tirs et styles fonctionnent.

L'image elle-même reste à construire sur votre serveur Docker.

---

## Modèle de données (base `battleship`, TablesDB)

Les trois tables ont la **sécurité par ligne activée** et **aucune permission au niveau de la table**. Un client n'a donc accès qu'aux lignes sur lesquelles une function lui a accordé `read`. Aucune permission d'écriture n'est jamais donnée à un utilisateur.

| Table    | Contenu                                                                                  | Lecture                                                                 | Index                                                                      |
| -------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `games`  | statut, joueurs, prêts, tour, vainqueur, `shotCount`, `lastShot` (JSON), `rematchGameId` | joueur 1 dès la création, joueur 2 ajouté par `join-game`               | `status`                                                                   |
| `boards` | `gameId`, `playerId`, `ships` (JSON)                                                     | **son propriétaire uniquement**, puis les deux joueurs en fin de partie | **unique** (`gameId`, `playerId`), `playerId`                              |
| `shots`  | `gameId`, `shooterId`, `x`, `y`, `result`, `sunkShipType`, `sunkShipCells`, `seq`        | les deux joueurs                                                        | **unique** (`gameId`, `shooterId`, `x`, `y`), **unique** (`gameId`, `seq`) |

IDs déterministes (définis dans `shared/src/ids.ts`) :

- plateau : `<gameId>-p1` / `<gameId>-p2` ;
- tir : `<gameId>-s<seq>` ;
- revanche : `r` + 19 caractères hexadécimaux du SHA-256 de l'ID de la partie d'origine.

Les IDs de base, de tables et de functions (`battleship`, `games`, `create-game`, etc.) sont centralisés dans `shared/src/ids.ts` et repris à l'identique dans `appwrite.config.json`.

---

## Functions

Toutes les functions :

- sont appelées en synchrone (`functions.createExecution({ functionId, body, async: false })`) ;
- ont `execute: ["users"]`, sauf `cleanup` (`execute: []`, cron uniquement) ;
- n'ont que les scopes `rows.read` et `rows.write` ;
- ont un timeout de 15 s (120 s pour `cleanup`).

L'appelant est identifié **uniquement** par `x-appwrite-user-id`. Les champs `userId` ou `playerId` éventuellement envoyés dans le corps sont ignorés, ce que le test e2e vérifie. Les écritures utilisent la clé dynamique de l'exécution (`x-appwrite-key`). Chaque réponse est du JSON `{ ok: true, data }` ou `{ ok: false, error: { code, message } }`, avec un statut HTTP cohérent.

| Function       | Corps                         | Rôle                                                                                                                                                                                  |
| -------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create-game`  | `{ name }`                    | crée une partie `waiting`, lisible par l'hôte                                                                                                                                         |
| `join-game`    | `{ gameId, name?, preview? }` | déjà joueur : renvoie sa place. `preview` : renvoie le pseudo de l'hôte sans rejoindre. Sinon : devient joueur 2 (`placing`) ou reçoit `GAME_FULL`                                    |
| `place-ships`  | `{ gameId, ships }`           | valide la flotte (règles de `shared/`), crée le plateau privé, passe « prêt ». Quand les deux joueurs sont prêts : `playing`, premier joueur tiré au sort (`crypto.randomInt`)        |
| `fire-shot`    | `{ gameId, x, y }`            | vérifie statut, tour et doublon, résout le tir sur le plateau adverse, enregistre le tir et met à jour la partie dans une **transaction**, détecte la victoire et révèle les plateaux |
| `forfeit-game` | `{ gameId }`                  | `abandoned`, l'adversaire gagne (s'il existe), plateaux révélés                                                                                                                       |
| `rematch`      | `{ gameId }`                  | nouvelle partie avec les mêmes joueurs, renseigne `rematchGameId` sur l'ancienne. L'adversaire reçoit l'invitation par Realtime                                                       |
| `cleanup`      | (cron `0 * * * *`)            | supprime les parties `waiting` de plus de 24 h et celles inactives depuis plus de 7 jours, avec leurs plateaux et leurs tirs                                                          |

Codes d'erreur stables : `BAD_REQUEST`, `UNAUTHENTICATED`, `RATE_LIMITED`, `INVALID_NAME`, `GAME_NOT_FOUND`, `GAME_FULL`, `NOT_A_PLAYER`, `INVALID_STATUS`, `ALREADY_READY`, `INVALID_PLACEMENT`, `NOT_YOUR_TURN`, `ALREADY_SHOT`, `INVALID_COORDINATES`, `CONFLICT`, `INTERNAL`.

**Partage de `shared/`** : chaque function est écrite en TypeScript et bundlée par esbuild (`functions/build.mjs`) en un seul fichier `dist/main.js`, minifié, qui contient `shared/`, `functions/lib/` et `node-appwrite`. Le déploiement n'exécute ni `npm install` ni build côté serveur. Le serveur exécute donc exactement le code validé localement par les tests et le typecheck.

---

## Temps réel et reconnexion

- Abonnements : la ligne `games/<gameId>` ; la table `shots` filtrée par une **requête Realtime** `equal(gameId)` (vérifiée sur 1.9.0) ; la table `boards`, filtrée de la même manière. Ce dernier abonnement couvre son propre plateau, et celui de l'adversaire après la révélation. Un second filtre par `gameId` est appliqué côté client.
- Les permissions de ligne s'appliquent aussi à Realtime. Le test e2e vérifie que, pendant toute la partie, chaque joueur ne reçoit d'événements **que pour son propre plateau**, et qu'un tiers abonné aux mêmes canaux ne reçoit **aucun** événement.
- L'état local n'est jamais la source de vérité. `useGame` recharge tout depuis la base (partie, tirs triés par `seq`, plateaux lisibles) dans ces cas : au chargement, à la réouverture du WebSocket, au retour du réseau (`online`), au retour sur l'onglet (`visibilitychange`), et dès qu'un trou est détecté dans la séquence des tirs.
- Une bannière « Reconnexion… » ou « Hors ligne » s'affiche si la coupure dure plus d'une seconde. Le test navigateur coupe le réseau d'un joueur pendant que l'autre tire, et vérifie que le tir est rattrapé au retour.
- Présence de l'adversaire (en ligne / déconnecté) : **non implémentée**. Approche simple possible : une colonne `lastSeen` mise à jour toutes les 20 s par une function légère, avec l'adversaire affiché « déconnecté » au-delà de 45 s.

---

## Liste de vérification sécurité

Chaque point est vérifié automatiquement par `npm run test:e2e`, contre l'instance réelle.

- [x] **Aucun client ne peut écrire** dans `games`, `boards` ou `shots` : les `createRow`, `updateRow` et `deleteRow` directs avec une session joueur sont refusés (401/404).
- [x] **Plateau adverse illisible avant la fin** : `getRow` du plateau adverse renvoie 404, `listRows` ne renvoie que son propre plateau, et aucun événement Realtime n'arrive sur le plateau adverse. La lecture devient possible après la fin de la partie.
- [x] **Un tiers qui connaît le `gameId` ne voit rien** : `getRow` de la partie, des plateaux et des tirs renvoie 404, l'aperçu renvoie `GAME_FULL` sans autre information, et il ne reçoit aucun événement Realtime.
- [x] **Identité issue de `x-appwrite-user-id` uniquement** : un `userId` forgé dans le corps est ignoré.
- [x] **Pseudos** : 2 à 20 caractères, nettoyés côté serveur (`sanitizeName` : caractères de contrôle et invisibles, `<>"'\`{}=\\`), et échappés par React (aucun `dangerouslySetInnerHTML`).
- [x] **Aucune clé API dans le front** : seuls l'endpoint et le projectId y figurent, et les functions utilisent la clé dynamique de leur exécution.
- [x] **Limite de débit** : 5 appels par seconde et par utilisateur, par conteneur de function (`RATE_LIMITED`). Elle s'ajoute aux contraintes structurelles : tour strict, `seq` unique.
- [x] **Triches tentées** : tirer hors de son tour (`NOT_YOUR_TURN`), deux fois sur la même case (`ALREADY_SHOT`), double-clic (un seul tir enregistré), deux cases en même temps (un seul tir accepté), rejoindre une partie pleine (`GAME_FULL`), deux joueurs qui rejoignent simultanément (un seul réussit), placement invalide ou incomplet, placer deux fois, tirer après la fin.

---

## Tests

- `npm test` : 22 tests unitaires de `shared/`. Ils couvrent les placements valides et invalides, le chevauchement, la sortie de grille, `ALLOW_ADJACENT`, les entrées mal formées, « touché », « coulé » et la victoire, le placement aléatoire (toujours valide sur 1000 itérations) et le nettoyage des pseudos.
- `npm run test:e2e` : partie complète entre quatre sessions anonymes réelles, avec toutes les triches ci-dessus, la vérification Realtime (dont celle du tiers), la revanche simultanée et l'abandon (environ 45 s).
- Pendant le développement, le front a aussi été joué de bout en bout dans Chrome sans interface (Playwright, deux contextes isolés, dont un mobile 390 px). Le scénario couvre : création, partage, placement au clic, au tap et aléatoire, aperçu invalide, joueur tiers, combat complet, rechargement en pleine partie, coupure réseau, victoire et défaite, révélation, revanche en temps réel et abandon. Ce script n'est pas inclus dans le dépôt pour ne pas ajouter de dépendance de navigateur.

---

## Décisions

1. **Appwrite 1.9.0 → TablesDB** (tables, rows, columns), comme demandé pour les versions ≥ 1.8. Colonnes texte en `varchar` (type `string` déprécié), énumérations en `enum`.
2. **CLI 28.18.0 (dernière) → `appwrite.config.json`**. Pour obtenir le format exact attendu par cette CLI, une table de test jetable a été créée, récupérée par `pull`, puis supprimée.
3. **SDK épinglés sur la génération du serveur** : `appwrite@24.1.1` (web) et `node-appwrite@23.1.0`, qui envoient tous deux `X-Appwrite-Response-Format: 1.9.0`. Les SDK les plus récents (web ≥ 25) utilisent un nouveau protocole Realtime, avec des abonnements envoyés par message, que le serveur 1.9.0 refuse (`Missing channels`). Le SDK web 24.2.0 et `node-appwrite` 24.0.0 visent quant à eux 1.9.1. À mettre à jour en même temps que le serveur.
4. **Runtime `node-21.0`**, le plus récent activé sur l'instance (voir les étapes manuelles pour passer à Node 22).
5. **Concurrence : transactions TablesDB + verrous par ID ou index unique.** Ce qui a été mesuré sur l'instance :
   - un conflit est bien détecté si une ligne mise en attente dans une transaction est modifiée avant le commit ;
   - la détection est **par ligne** : l'activité d'autres parties n'interfère pas ;
   - en 1.9.0, une transaction qui touche **deux lignes de la même table** échoue systématiquement en conflit, même sans concurrence. Chaque transaction touche donc au plus une ligne par table (ex. `shots` créé + `games` mis à jour).

   La stratégie a deux volets. D'abord, on lit la partie, on met la mise à jour en attente dans la transaction, puis on **relit** : si `$updatedAt` a changé, on abandonne. Ensuite, le commit refuse toute écriture concurrente postérieure. En cas de conflit, la function relit et réessaie, jusqu'à 4 fois. Pour `fire-shot`, l'ID déterministe `<gameId>-s<seq>` et l'index unique (`gameId`, `seq`) garantissent en plus qu'un seul tir peut exister par numéro de coup.

6. **Index (`gameId`, `seq`) unique** (et non simple) : il sert de verrou atomique contre deux tirs du même tour.
7. **Révélation et revanche hors transaction** (deux lignes de la même table) mais **idempotentes**. La révélation est réessayée 3 fois. Un appel à `join-game` par un joueur sur une partie terminée la rejoue si besoin, et le front le fait automatiquement si le plateau adverse n'apparaît pas. La revanche a un ID déterministe : deux demandes simultanées aboutissent à la même partie (vérifié).
8. **Le second joueur voit la partie sans permission sur la ligne** : `join-game` en mode `preview` ne renvoie que le pseudo de l'hôte et le statut `waiting`. Une partie pleine ou terminée renvoie `GAME_FULL`, sans autre information. Aucune lecture n'est donnée à `Role.users()`.
9. **Rejoindre** : si l'appelant est déjà joueur (rechargement, autre onglet), `join-game` renvoie simplement sa place.
10. **`place-ships` fait un upsert** du plateau, mais une flotte validée n'est plus modifiable (`ALREADY_READY`). Le joueur 1 peut placer pendant `waiting`.
11. **Tours** : premier joueur tiré au sort côté serveur. `EXTRA_TURN_ON_HIT = false` et `ALLOW_ADJACENT = true` sont dans `shared/src/constants.ts`, utilisés à la fois par le front et par les functions.
12. **Double-clic** : si le même joueur renvoie le dernier tir enregistré, `fire-shot` renvoie la même réponse (`replayed: true`) au lieu d'une erreur.
13. **Limite de débit en mémoire**, par conteneur (meilleur effort). Appwrite applique aussi ses propres limites sur l'endpoint d'exécution.
14. **Abonnement Realtime différé de 120 ms** au montage. Cela absorbe le double montage du mode Strict de React et les navigations rapides, qui sinon ferment un WebSocket encore en cours d'ouverture.
15. **Textes** : tous dans `web/src/i18n/fr.ts`. Pour traduire, ajouter un fichier de même forme et changer l'export de `i18n/index.ts`.
16. **Sons** : synthétisés en Web Audio (aucun fichier à charger), **désactivés par défaut**, préférence mémorisée dans `localStorage`.
17. **Accessibilité** : formes distinctes en plus des couleurs (rond = à l'eau, croix = touché, croix épaisse sur hachures = coulé), légende, focus clavier visible, navigation aux flèches dans les grilles, `aria-label` par case (« B5, touché »), dialogue d'abandon natif (`<dialog>`), respect de `prefers-reduced-motion`.
18. **Pensé d'abord pour le téléphone** (vérifié en 360×740, 375×667, 430×932 et en paysage, sans aucun débordement horizontal) :
    - **Combat** : une seule grille à la fois, en pleine largeur (cases de 28 à 34 px). La grille utile s'affiche toute seule : ma flotte pendant le tour adverse, pour voir le tir arriver, puis la grille ennemie à mon tour. La bascule attend 1,2 s pour laisser voir le résultat. Les onglets « Attaque » et « Ma flotte » permettent de changer à la main. Le bandeau de tour reste collé en haut de l'écran. Sur ordinateur (≥ 1024 px), les deux grilles restent côte à côte.
    - **Placement** : navires en puces au-dessus de la grille (pas d'aller-retour), outils « Pivoter / Aléatoire / Effacer » sous la grille, et « Prêt ! » collé en bas de l'écran. Les consignes sont adaptées au tactile. On touche un navire puis une case, et on touche un navire posé pour le reprendre. Le glisser-déposer et la touche R restent disponibles sur ordinateur.
    - **Confort** : zones sûres (encoche, barre d'accueil), champs en 16 px (pas de zoom automatique sur iPhone), pas d'effet de survol « collé » au toucher, retour visuel à l'appui, pas de sélection de texte ni de menu contextuel sur la grille. « Partager » (partage natif du téléphone) est le bouton principal de l'écran d'attente. « Abandonner » est en bas de page, loin du pouce.
    - **Paysage** : bandeau compact et non collant, grille limitée à la hauteur de l'écran, et suggestion de passer en portrait (cases plus grandes).
19. **Site Appwrite** : le build est fait **localement**, car le serveur n'a pas accès à `shared/`. La « commande de build » du site est un simple `echo` exigé par la CLI.

## Limites connues

- **Démarrage à froid** : une rafale d'une dizaine d'appels simultanés sur une function « froide » peut faire échouer certaines exécutions côté plateforme (`Execution timed out`), avant même l'exécution du code. Le jeu normal (appels séquentiels, double-clic) n'est pas concerné. Les bundles minifiés et la spécification 1 vCPU réduisent ce risque.
- **Bruit dans la console du navigateur** : un 401 (aucune session au premier chargement) et des 404 (partie non lisible avant d'avoir rejoint) sont des réponses attendues, affichées par le navigateur. Le SDK journalise aussi `WebSocket error` quand il remplace un socket en cours d'ouverture, puis se reconnecte seul.
- **50 nouvelles sessions anonymes par heure et par adresse IP** (limite anti-abus d'Appwrite). Un joueur garde sa session, donc le jeu normal n'est pas concerné. En revanche, plus de 50 nouveaux joueurs en une heure derrière la même connexion (wifi d'un événement, réseau d'entreprise) seraient bloqués temporairement : l'application l'explique alors clairement. Pour lever la limite, utilisez la variable serveur `_APP_OPTIONS_ABUSE`, qui désactive toutefois toutes les protections anti-abus.
- `shotCount` et `seq` sont plafonnés à 1000 en base, très au-delà des 200 tirs possibles au maximum.
