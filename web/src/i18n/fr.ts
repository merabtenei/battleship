import type { ErrorCode, ShipType, ShotResult } from '@shared/index.js';

/**
 * Tous les textes de l'interface. Pour traduire : copier ce fichier (ex. en.ts) en gardant la même forme,
 * puis changer l'export de i18n/index.ts.
 */
export const fr = {
  appName: 'Bataille navale',
  tagline: 'Deux joueurs, une grille, aucune pitié.',

  common: {
    loading: 'Chargement…',
    retry: 'Réessayer',
    home: 'Accueil',
    newGame: 'Nouvelle partie',
    cancel: 'Annuler',
    confirm: 'Confirmer',
    close: 'Fermer',
    you: 'Vous',
    opponent: 'Adversaire',
  },

  sound: {
    on: 'Sons activés',
    off: 'Sons désactivés',
    toggle: 'Activer ou désactiver les sons',
  },

  connection: {
    reconnecting: 'Reconnexion…',
    offline: 'Hors ligne : la partie reprendra au retour du réseau.',
    restored: 'Connexion rétablie',
  },

  session: {
    creating: 'Connexion au serveur…',
    failed: 'Impossible de se connecter au serveur.',
    rateLimited: 'Trop de nouveaux joueurs depuis ce réseau en peu de temps. Réessayez dans quelques minutes.',
  },

  name: {
    label: 'Votre pseudo',
    placeholder: 'Capitaine Nemo',
    help: (min: number, max: number) => `${min} à ${max} caractères.`,
    invalid: (min: number, max: number) => `Le pseudo doit faire entre ${min} et ${max} caractères.`,
  },

  home: {
    title: 'Bataille navale',
    intro: 'Créez une partie, envoyez le lien à votre adversaire et placez votre flotte.',
    create: 'Créer une partie',
    creating: 'Création…',
    rules: 'Règles : grille 10×10, 5 navires, un tir par tour. Le premier qui coule toute la flotte adverse gagne.',
  },

  join: {
    title: 'Invitation à une partie',
    invitedBy: (host: string) => `${host} vous défie !`,
    cta: 'Rejoindre',
    joining: 'Connexion à la partie…',
  },

  full: {
    title: 'Partie complète',
    text: 'Cette partie a déjà deux joueurs ou n’est plus disponible.',
  },

  notFound: {
    title: 'Partie introuvable',
    text: 'Le lien est peut-être incorrect, ou la partie a expiré.',
    pageTitle: 'Page introuvable',
  },

  errorScreen: {
    title: 'Oups, quelque chose s’est mal passé',
  },

  waiting: {
    title: 'En attente de l’adversaire',
    text: 'Envoyez ce lien à votre adversaire. Vous pouvez placer vos navires en attendant.',
    linkLabel: 'Lien de la partie',
    copy: 'Copier',
    copied: 'Lien copié',
    copyFailed: 'Copie impossible : sélectionnez le lien à la main.',
    share: 'Partager',
    shareTitle: 'Bataille navale',
    shareText: (host: string) => `${host} vous défie à la bataille navale !`,
    qr: 'QR code du lien de la partie',
    showQr: 'Afficher le QR code',
    hideQr: 'Masquer le QR code',
  },

  placement: {
    title: 'Placez votre flotte',
    help: 'Choisissez un navire puis une case. Glissez-déposez sur ordinateur. Touche R : pivoter.',
    helpTouch: 'Touchez un navire, puis la case de départ. Touchez un navire posé pour le reprendre.',
    rotate: 'Pivoter (R)',
    rotateShort: 'Pivoter',
    randomShort: 'Aléatoire',
    resetShort: 'Effacer',
    horizontal: 'Horizontal',
    vertical: 'Vertical',
    random: 'Placement aléatoire',
    reset: 'Réinitialiser',
    ready: 'Prêt !',
    sending: 'Envoi…',
    remaining: (n: number) => (n === 0 ? 'Flotte complète' : `${n} navire${n > 1 ? 's' : ''} à placer`),
    selected: (ship: string) => `Navire sélectionné : ${ship}`,
    pickShip: 'Sélectionnez un navire à placer.',
    placedHint: 'Touchez un navire posé pour le déplacer.',
    invalid: {
      OUT_OF_BOUNDS: 'Le navire sort de la grille.',
      OVERLAP: 'Le navire chevauche un autre navire.',
      ADJACENT: 'Les navires ne doivent pas se toucher.',
    } as Record<string, string>,
    waitingOpponent: 'Flotte validée. En attente que l’adversaire soit prêt…',
    opponentReady: (name: string) => `${name} est prêt.`,
    opponentPlacing: (name: string) => `${name} place sa flotte…`,
  },

  battle: {
    yourTurn: 'À vous de tirer !',
    theirTurn: (name: string) => `Tour de ${name}…`,
    enemyGrid: 'Grille ennemie',
    views: 'Grille affichée',
    tabEnemy: 'Attaque',
    tabMine: 'Ma flotte',
    portraitHint: 'Astuce : en mode portrait, les cases sont plus grandes.',
    myFleet: 'Ma flotte',
    log: 'Derniers coups',
    noShots: 'Aucun tir pour l’instant.',
    enemyFleet: 'Flotte ennemie',
    sunkCount: (n: number, total: number) => `${n}/${total} coulés`,
    shotLine: (who: string, coord: string, result: string) => `${who} → ${coord} : ${result}`,
    firing: 'Tir en cours…',
    forfeit: 'Abandonner',
    forfeitTitle: 'Abandonner la partie ?',
    forfeitText: 'Votre adversaire sera déclaré vainqueur.',
    legend: 'Légende',
  },

  result: {
    miss: 'À l’eau',
    hit: 'Touché !',
    sunk: 'Coulé !',
  } satisfies Record<ShotResult, string>,

  feedback: {
    sunk: (ship: string) => `Coulé : ${ship} !`,
    youSunk: (ship: string) => `Vous avez coulé le ${ship} !`,
    theySunk: (ship: string) => `Votre ${ship} a été coulé !`,
  },

  end: {
    victory: 'Victoire !',
    defeat: 'Défaite',
    victoryText: 'Toute la flotte ennemie est par le fond.',
    defeatText: 'Votre flotte a été coulée.',
    opponentForfeited: (name: string) => `${name} a abandonné la partie.`,
    youForfeited: 'Vous avez abandonné la partie.',
    cancelled: 'Partie annulée.',
    rematch: 'Revanche',
    rematchCreating: 'Création de la revanche…',
    rematchInvite: 'Votre adversaire propose une revanche !',
    rematchJoin: 'Rejoindre la revanche',
    opponentFleet: 'Flotte adverse',
    shots: (n: number) => `${n} tirs au total`,
  },

  cell: {
    label: (coord: string, state: string) => `${coord}${state ? ', ' + state : ''}`,
    water: 'eau',
    ship: 'navire',
    miss: 'à l’eau',
    hit: 'touché',
    sunk: 'coulé',
    preview: 'aperçu',
    invalid: 'placement impossible',
  },

  ships: {
    carrier: 'Porte-avions',
    cruiser: 'Croiseur',
    destroyer: 'Contre-torpilleur',
    submarine: 'Sous-marin',
    torpedo: 'Torpilleur',
  } satisfies Record<ShipType, string>,

  errors: {
    NETWORK: 'Erreur réseau. Vérifiez votre connexion.',
    BAD_REQUEST: 'Requête invalide.',
    UNAUTHENTICATED: 'Session expirée, rechargez la page.',
    RATE_LIMITED: 'Doucement ! Trop d’actions en peu de temps.',
    INVALID_NAME: 'Pseudo invalide.',
    GAME_NOT_FOUND: 'Partie introuvable.',
    GAME_FULL: 'Cette partie est complète.',
    NOT_A_PLAYER: 'Vous ne participez pas à cette partie.',
    INVALID_STATUS: 'Action impossible à ce stade de la partie.',
    ALREADY_READY: 'Votre flotte est déjà validée.',
    INVALID_PLACEMENT: 'Placement invalide.',
    NOT_YOUR_TURN: 'Ce n’est pas votre tour.',
    ALREADY_SHOT: 'Vous avez déjà tiré sur cette case.',
    INVALID_COORDINATES: 'Case invalide.',
    CONFLICT: 'Action simultanée, réessayez.',
    INTERNAL: 'Erreur du serveur, réessayez.',
  } satisfies Record<ErrorCode | 'NETWORK', string>,
};

export type Messages = typeof fr;
