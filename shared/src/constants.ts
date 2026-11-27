/** Taille de la grille (carrée). */
export const GRID_SIZE = 10;

/** Règle classique : les navires peuvent se toucher (bord ou coin). Passer à `false` pour l'interdire. */
export const ALLOW_ADJACENT = true;

/** Variante : rejouer après un tir « touché » ou « coulé ». Règle classique : `false`. */
export const EXTRA_TURN_ON_HIT = false;

export const SHIP_TYPES = ['carrier', 'cruiser', 'destroyer', 'submarine', 'torpedo'] as const;
export type ShipType = (typeof SHIP_TYPES)[number];

/** Flotte réglementaire. Les noms affichés sont dans les fichiers de traduction du front. */
export const FLEET: ReadonlyArray<{ type: ShipType; size: number }> = [
  { type: 'carrier', size: 5 }, // Porte-avions
  { type: 'cruiser', size: 4 }, // Croiseur
  { type: 'destroyer', size: 3 }, // Contre-torpilleur
  { type: 'submarine', size: 3 }, // Sous-marin
  { type: 'torpedo', size: 2 }, // Torpilleur
];

export const SHIP_SIZES: Readonly<Record<ShipType, number>> = Object.fromEntries(
  FLEET.map((s) => [s.type, s.size]),
) as Record<ShipType, number>;

/** Nombre total de cases occupées par la flotte (17 en règle classique). */
export const FLEET_CELLS = FLEET.reduce((n, s) => n + s.size, 0);

export const NAME_MIN = 2;
export const NAME_MAX = 20;

/** Limite de débit côté functions : 5 appels par seconde et par utilisateur. */
export const RATE_LIMIT = { max: 5, windowMs: 1000 } as const;
