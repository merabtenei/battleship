# Projet : Bataille navale en ligne (React + Appwrite)

Tu vas construire de A à Z un jeu de bataille navale multijoueur en ligne, pour deux joueurs, avec un frontend React et un backend Appwrite auto-hébergé déjà en place. Lis tout ce document avant de commencer, propose-moi un plan court, puis implémente étape par étape en vérifiant chaque étape.

---

## 1. Contexte et contraintes

- **Instance Appwrite existante** : `https://xaw.gouraya.app` (endpoint API : `https://xaw.gouraya.app/v1`). Ne crée pas d'autre backend et n'utilise pas d'autre service.
- **Vérifie d'abord la version du serveur** (`GET https://xaw.gouraya.app/v1/health/version`) et adapte-toi :
  - Appwrite ≥ 1.8 : utilise l'API **TablesDB** (tables / rows / columns), `TablesDB` côté SDK et `Channel.tablesdb(...)` pour Realtime.
  - Version plus ancienne : utilise l'API Databases (collections / documents / attributes). Dis-moi laquelle tu as retenue.
- Installe la **dernière version de l'Appwrite CLI** et utilise le fichier de configuration qu'elle attend (`appwrite.config.json` pour les CLI récentes, `appwrite.json` pour les plus anciennes). Ce fichier est la **source de vérité** : il doit permettre de tout déployer avec `appwrite push` (base, tables, colonnes, index, permissions, functions).
- Je te fournirai l'ID du projet. En attendant, mets-le dans un placeholder `<PROJECT_ID>` et dans les fichiers `.env`.
- **Authentification : uniquement des sessions anonymes** (`account.createAnonymousSession()`). Pas d'email ni de mot de passe, pas d'OAuth.

## 2. Stack technique

- **Frontend** : Vite + React 18+ + TypeScript, React Router, SDK web `appwrite` (dernière version), Tailwind CSS. Gestion d'état simple (hooks + context, ou Zustand si besoin) ; pas de Redux.
- **Backend** : Appwrite Functions en **Node.js (runtime Node 22 ou le plus récent disponible sur l'instance)**, en TypeScript ou JS ESM, avec le SDK `node-appwrite`.
- **Logique de jeu partagée** : un module `shared/` (pur TypeScript, sans dépendances) qui contient les types, les constantes (taille de grille, flotte) et les fonctions de validation (placement valide, résultat d'un tir, flotte coulée). Il est utilisé par le front (validation instantanée de l'interface) **et** par les functions (validation qui fait autorité). Choisis un mécanisme fiable pour le copier ou le bundler dans chaque function au déploiement.

Structure attendue :

```
/
├── appwrite.config.json   (ou appwrite.json selon la CLI)
├── shared/                logique de jeu pure + tests
├── functions/
│   ├── create-game/
│   ├── join-game/
│   ├── place-ships/
│   ├── fire-shot/
│   └── forfeit-game/
├── web/                   app React (Vite)
└── README.md
```

## 3. Parcours utilisateur

1. **Arrivée sur `/`** : si aucune session n'existe, on crée une session anonyme sans rien demander. Écran d'accueil : champ **pseudo** (2 à 20 caractères, trim, caractères dangereux filtrés) et bouton **« Créer une partie »**. Le pseudo est enregistré via `account.updateName()` et pré-rempli lors des visites suivantes.
2. **Création** : appel de la function `create-game` → redirection vers `/game/:gameId`. Écran **« En attente de l'adversaire »** avec :
   - le lien de la partie (`https://<domaine>/game/:gameId`) ;
   - un bouton **Copier** (`navigator.clipboard`, avec un retour visuel « Lien copié ») ;
   - un bouton **Partager** (`navigator.share` quand il est disponible, masqué sinon) ;
   - en option, un QR code du lien.
     Pendant l'attente, le premier joueur **peut déjà placer ses navires**.
3. **Le second joueur ouvre le lien** : session anonyme créée automatiquement, saisie du pseudo puis **« Rejoindre »** → function `join-game`. Les deux écrans se mettent à jour en temps réel.
   - Si la partie est déjà complète, afficher « Partie complète » avec un bouton pour créer une nouvelle partie.
   - Si l'utilisateur est déjà l'un des deux joueurs (rechargement, autre onglet), le remettre directement dans la partie.
4. **Placement** : grille 10×10. Placement par glisser-déposer et/ou clic, rotation avec un bouton et avec la touche `R`, bouton « Placement aléatoire » et bouton « Réinitialiser ». Les placements invalides sont visibles avant l'envoi. Le bouton **« Prêt »** envoie la flotte à `place-ships`. On affiche ensuite « En attente que l'adversaire soit prêt ».
5. **Combat** : quand les deux joueurs sont prêts, la partie passe en `playing` et le premier joueur est tiré au sort côté serveur. Deux grilles :
   - **ma flotte** (mes navires et les tirs reçus) ;
   - **grille ennemie** (mes tirs : à l'eau, touché, coulé). On ne peut cliquer que quand c'est notre tour, et seulement sur des cases pas encore visées.
     Indicateur de tour très visible, journal des derniers coups, animation et retour visuel pour « touché » et « coulé » (nom du navire coulé). Quand un navire ennemi est coulé, on révèle toutes ses cases.
6. **Fin de partie** : écran victoire ou défaite. À la fin, on révèle la flotte adverse complète. Bouton **« Revanche »** (crée une nouvelle partie avec les mêmes joueurs, et l'autre joueur reçoit une invitation en temps réel) et bouton « Nouvelle partie ».
7. **Abandon** : bouton « Abandonner » (avec confirmation) → `forfeit-game`.

## 4. Règles du jeu (classiques)

- Grille 10×10, coordonnées A–J et 1–10 affichées.
- Flotte : Porte-avions (5), Croiseur (4), Contre-torpilleur (3), Sous-marin (3), Torpilleur (2).
- Navires horizontaux ou verticaux, entièrement dans la grille, sans chevauchement. Les navires **peuvent se toucher** (règle classique). Mets cette règle dans une constante `ALLOW_ADJACENT` facile à changer.
- Tour par tour **strict** : un tir par tour, que ce soit « touché » ou non. Mets cette règle dans une constante `EXTRA_TURN_ON_HIT = false` pour la variante.
- Victoire quand tous les navires adverses sont coulés.

## 5. Modèle de données

Base : `battleship`. Adapte les types à l'API retenue (TablesDB ou Databases). **Active la sécurité au niveau des lignes** (row/document security) sur toutes les tables. **Aucune permission d'écriture côté client** : toutes les écritures passent par les functions.

### Table `games`

| Colonne         | Type                                                            | Notes                                            |
| --------------- | --------------------------------------------------------------- | ------------------------------------------------ |
| `status`        | enum : `waiting`, `placing`, `playing`, `finished`, `abandoned` | indexé                                           |
| `player1Id`     | string(36)                                                      | userId                                           |
| `player1Name`   | string(20)                                                      |                                                  |
| `player2Id`     | string(36), nullable                                            |                                                  |
| `player2Name`   | string(20), nullable                                            |                                                  |
| `player1Ready`  | boolean                                                         | défaut false                                     |
| `player2Ready`  | boolean                                                         | défaut false                                     |
| `currentTurn`   | string(36), nullable                                            | userId                                           |
| `winnerId`      | string(36), nullable                                            |                                                  |
| `shotCount`     | integer                                                         | défaut 0, sert de numéro de séquence             |
| `lastShot`      | string (JSON court), nullable                                   | `{by, x, y, result, sunkShip?}` pour l'animation |
| `rematchGameId` | string(36), nullable                                            |                                                  |

Permissions de ligne : `read` pour `Role.user(player1Id)` à la création, puis pour `Role.user(player2Id)` ajouté par `join-game`.
**Attention** : avant que le second joueur rejoigne, il doit pouvoir voir que la partie existe et qu'elle est en attente. Ne donne pas la lecture de `games` à `Role.users()`. Le front du second joueur appelle `join-game` directement et affiche ce que la function renvoie (pseudo de l'hôte, statut). Si tu trouves une approche plus propre, propose-la.

### Table `boards` (secrète)

| Colonne    | Type                                                            |
| ---------- | --------------------------------------------------------------- |
| `gameId`   | string(36), indexé                                              |
| `playerId` | string(36), indexé                                              |
| `ships`    | string (JSON) : `[{type, x, y, orientation, cells:[[x,y]...]}]` |

Permissions : `read` **uniquement** pour `Role.user(playerId)`. L'adversaire ne doit **jamais** pouvoir lire ce plateau, ni par l'API ni par Realtime. C'est le point de sécurité central du jeu.
Index unique (`gameId`, `playerId`).

### Table `shots`

| Colonne         | Type                                                                 |
| --------------- | -------------------------------------------------------------------- |
| `gameId`        | string(36), indexé                                                   |
| `shooterId`     | string(36)                                                           |
| `x`, `y`        | integer 0–9                                                          |
| `result`        | enum : `miss`, `hit`, `sunk`                                         |
| `sunkShipType`  | string, nullable                                                     |
| `sunkShipCells` | string (JSON), nullable : révélé seulement quand le navire est coulé |
| `seq`           | integer                                                              |

Permissions : `read` pour les deux joueurs. Index unique (`gameId`, `shooterId`, `x`, `y`) pour bloquer les doublons au niveau de la base. Index (`gameId`, `seq`).

## 6. Functions (logique qui fait autorité côté serveur)

Toutes les functions :

- sont appelées depuis le front avec `functions.createExecution(id, JSON.stringify(body), false /* sync */)` ;
- ont `execute: ["users"]` dans la config ;
- identifient l'appelant **uniquement** via l'en-tête `x-appwrite-user-id` (et jamais via un userId envoyé dans le corps de la requête) ;
- utilisent la clé API dynamique de la function (`req.headers['x-appwrite-key']` ou la variable d'environnement prévue selon la version) avec des scopes minimaux ;
- valident toutes les entrées, renvoient du JSON `{ ok, data | error: { code, message } }` avec des codes d'erreur stables (`GAME_NOT_FOUND`, `GAME_FULL`, `NOT_YOUR_TURN`, `ALREADY_SHOT`, `INVALID_PLACEMENT`, etc.) ;
- ont un timeout court et des logs utiles via `context.log` / `context.error`.

1. **`create-game`** `{ name }` → crée la ligne `games` (`status: waiting`) avec les permissions de player1 → renvoie `gameId`.
2. **`join-game`** `{ gameId, name }` → si l'appelant est déjà joueur, renvoie l'état. Sinon, si `player2Id` est vide et que l'appelant n'est pas player1 : il devient player2, on ajoute sa permission de lecture et le statut passe à `placing`. Sinon, erreur `GAME_FULL`. **Gère la concurrence** : deux personnes qui rejoignent en même temps. Utilise les transactions de la base si l'instance les supporte, sinon une stratégie de type « relire, puis vérifier après l'écriture ».
3. **`place-ships`** `{ gameId, ships }` → l'appelant est un joueur, le statut est `waiting` ou `placing`, la flotte est complète et valide (validation de `shared/`). On fait un upsert de `boards` avec les permissions privées et on passe `playerXReady = true`. Si les deux joueurs sont prêts : `status: playing` et `currentTurn` tiré au hasard. Une fois prêt, le placement n'est plus modifiable.
4. **`fire-shot`** `{ gameId, x, y }` → vérifie le statut `playing`, que c'est le tour de l'appelant et que la case n'a pas encore été visée. Lit le plateau adverse (seule la function peut le faire), calcule `miss` / `hit` / `sunk`, crée la ligne `shots`, incrémente `shotCount`, met à jour `lastShot`, change `currentTurn` (selon `EXTRA_TURN_ON_HIT`) et détecte la victoire (`status: finished`, `winnerId`). À la fin de la partie, donne aux deux joueurs l'accès en lecture aux deux `boards` pour la révélation. Cette function doit être **atomique et idempotente** autant que possible : un double-clic ne doit pas produire deux tirs.
5. **`forfeit-game`** `{ gameId }` → l'adversaire gagne, `status: abandoned`.
6. _(Optionnel)_ **`rematch`** `{ gameId }` → crée une nouvelle partie avec les mêmes joueurs et renseigne `rematchGameId` sur l'ancienne partie.
7. _(Optionnel, function planifiée)_ **`cleanup`** (cron, toutes les heures) : supprime les parties `waiting` de plus de 24 h et les parties terminées de plus de 7 jours, avec leurs `boards` et `shots`.

## 7. Temps réel

- Abonne-toi via Realtime à la ligne `games/{gameId}` et aux lignes `shots` filtrées sur `gameId` (utilise les requêtes Realtime si la version les supporte, sinon filtre côté client). Abonne-toi aussi à son propre `board`.
- Realtime respecte les permissions : vérifie que l'adversaire ne reçoit **aucun** événement sur le `board` de l'autre joueur.
- Au rechargement ou à la reconnexion, recharge tout l'état depuis la base (partie, tirs triés par `seq`, son propre plateau). L'état local se reconstruit à partir des données, il n'est jamais la source de vérité.
- Gère la reconnexion WebSocket : indicateur « Reconnexion… » et resynchronisation quand la connexion revient.
- _(Optionnel)_ Présence de l'adversaire (« en ligne / déconnecté ») : par exemple une colonne `lastSeen` mise à jour toutes les 20 s par une function légère. Propose une solution simple ou laisse de côté.

## 8. Sécurité : liste de vérification à respecter

- [ ] Aucun client ne peut écrire directement dans `games`, `boards` ou `shots`.
- [ ] Un joueur ne peut jamais lire le plateau adverse avant la fin de la partie (teste-le en appelant l'API directement avec la session du joueur B).
- [ ] Un tiers qui connaît le `gameId` ne voit rien de la partie en cours.
- [ ] L'identité vient toujours de `x-appwrite-user-id`, jamais du corps de la requête.
- [ ] Les pseudos sont limités en longueur et échappés à l'affichage (React le fait déjà, pas de `dangerouslySetInnerHTML`).
- [ ] Le front n'expose aucune clé API. Seuls l'endpoint et le projectId sont publics.
- [ ] Rate-limit raisonnable côté function (par exemple refuser plus de 5 tirs par seconde pour un même utilisateur).

## 9. Configuration et déploiement

- `web/.env.example` :
  ```
  VITE_APPWRITE_ENDPOINT=https://xaw.gouraya.app/v1
  VITE_APPWRITE_PROJECT_ID=<PROJECT_ID>
  VITE_APPWRITE_DATABASE_ID=battleship
  ```
- Les IDs des tables et des functions sont des constantes lisibles (`games`, `boards`, `shots`, `create-game`…) et sont partagés entre `appwrite.config.json`, le front et les functions.
- Dans le README, documente les étapes manuelles à faire dans la console Appwrite :
  1. activer la méthode d'authentification **Anonymous** pour le projet ;
  2. ajouter une **plateforme Web** avec le hostname du front (en local `localhost`, plus le domaine de prod) pour le CORS ;
  3. vérifier que le runtime Node choisi est activé sur l'instance auto-hébergée (`_APP_FUNCTIONS_RUNTIMES`) ;
  4. `appwrite login --endpoint https://xaw.gouraya.app/v1`, puis `appwrite push tables` (ou `collections`) et `appwrite push functions`.
- _(Optionnel)_ Déploiement du front sur **Appwrite Sites** si l'instance le supporte, déclaré dans le même fichier de config. Sinon, fais un build statique et explique comment le déployer.
- Ajoute des scripts npm à la racine : `dev`, `build`, `test`, `deploy:db`, `deploy:functions`, `deploy:all`.

## 10. UI / UX

- Responsive et **jouable sur mobile** (les deux grilles empilées sur petit écran, tap pour tirer, placement mobile utilisable sans glisser-déposer).
- Thème marin soigné (bleus profonds, cases à l'eau en vagues, touché en explosion ou en rouge, coulé en navire grisé ou barré). Accessible : bon contraste, focus clavier visible, et des formes en plus des couleurs pour distinguer à l'eau, touché et coulé (pour les personnes daltoniennes).
- Toute l'interface est en **français**, avec les textes centralisés dans un fichier pour permettre une traduction plus tard.
- Petits sons optionnels (activables ou désactivables, désactivés par défaut).
- États de chargement, d'erreur réseau et de partie introuvable traités proprement, sans écran blanc.

## 11. Tests et qualité

- Tests unitaires (Vitest) de `shared/` : placements valides et invalides, chevauchement, sortie de grille, détection de « touché », « coulé » et victoire, placement aléatoire toujours valide (sur 1000 itérations).
- Tests des functions avec un mock du SDK, ou script d'intégration contre l'instance avec deux sessions anonymes, qui simule une partie complète **et tente les triches** (lire le plateau adverse, tirer hors de son tour, tirer deux fois sur la même case, rejoindre une partie pleine).
- ESLint et Prettier, TypeScript strict.

## 12. Méthode de travail attendue

1. Vérifie la version de l'instance et l'API à utiliser, puis donne-moi un plan bref.
2. `shared/` et ses tests.
3. `appwrite.config.json` : base, tables, index, permissions, functions. Montre-le-moi avant de pousser.
4. Les functions, une par une.
5. Le front : accueil, puis attente et partage, puis placement, puis combat, puis fin de partie.
6. Le temps réel et la reconnexion.
7. Le test d'intégration de bout en bout et la checklist de sécurité.
8. Le README complet.

Pose-moi une question seulement si tu es vraiment bloqué (par exemple pour l'ID du projet ou une clé d'accès CLI). Pour le reste, fais des choix raisonnables et note-les dans le README, section « Décisions ».
