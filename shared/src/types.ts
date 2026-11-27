import type { ShipType } from './constants.js';

export type Orientation = 'H' | 'V';
/** [x, y] : x = colonne (A–J), y = ligne (1–10), indices 0–9. */
export type Cell = [number, number];

export interface ShipPlacement {
  type: ShipType;
  x: number;
  y: number;
  orientation: Orientation;
}

export interface PlacedShip extends ShipPlacement {
  cells: Cell[];
}

export type GameStatus = 'waiting' | 'placing' | 'playing' | 'finished' | 'abandoned';
export type ShotResult = 'miss' | 'hit' | 'sunk';

export interface LastShot {
  by: string;
  x: number;
  y: number;
  result: ShotResult;
  sunkShip?: ShipType;
  seq: number;
}

/** Colonnes de la table `games` (hors champs système Appwrite). */
export interface GameData {
  status: GameStatus;
  player1Id: string;
  player1Name: string;
  player2Id: string | null;
  player2Name: string | null;
  player1Ready: boolean;
  player2Ready: boolean;
  currentTurn: string | null;
  winnerId: string | null;
  shotCount: number;
  /** JSON sérialisé de `LastShot`. */
  lastShot: string | null;
  rematchGameId: string | null;
}

/** Colonnes de la table `boards`. */
export interface BoardData {
  gameId: string;
  playerId: string;
  /** JSON sérialisé de `PlacedShip[]`. */
  ships: string;
}

/** Colonnes de la table `shots`. */
export interface ShotData {
  gameId: string;
  shooterId: string;
  x: number;
  y: number;
  result: ShotResult;
  sunkShipType: ShipType | null;
  /** JSON sérialisé de `Cell[]`, seulement quand le navire est coulé. */
  sunkShipCells: string | null;
  seq: number;
}
