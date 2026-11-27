/**
 * Identifiants lisibles partagés entre appwrite.config.json, le front et les functions.
 * Toute modification ici doit être reportée dans appwrite.config.json.
 */
export const DATABASE_ID = 'battleship';

export const TABLES = {
  games: 'games',
  boards: 'boards',
  shots: 'shots',
} as const;

export const FUNCTIONS = {
  createGame: 'create-game',
  joinGame: 'join-game',
  placeShips: 'place-ships',
  fireShot: 'fire-shot',
  forfeitGame: 'forfeit-game',
  rematch: 'rematch',
  cleanup: 'cleanup',
} as const;

export type PlayerSlot = 1 | 2;

/** ID déterministe du plateau d'un joueur : un seul plateau par emplacement et par partie. */
export function boardRowId(gameId: string, slot: PlayerSlot): string {
  return `${gameId}-p${slot}`;
}

/**
 * ID déterministe d'un tir : le numéro de séquence fait partie de la clé primaire,
 * donc deux tirs concurrents pour le même tour ne peuvent pas être créés tous les deux.
 */
export function shotRowId(gameId: string, seq: number): string {
  return `${gameId}-s${seq}`;
}

/** Format des IDs Appwrite : 1 à 36 caractères [a-zA-Z0-9._-], sans caractère spécial en tête. */
export const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/;

export function isValidId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value);
}
