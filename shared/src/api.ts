import type { ShipType } from './constants.js';
import type { Cell, GameStatus, ShipPlacement, ShotResult } from './types.js';

/** Codes d'erreur stables renvoyés par les functions. */
export const ERROR_CODES = [
  'BAD_REQUEST',
  'UNAUTHENTICATED',
  'RATE_LIMITED',
  'INVALID_NAME',
  'GAME_NOT_FOUND',
  'GAME_FULL',
  'NOT_A_PLAYER',
  'INVALID_STATUS',
  'ALREADY_READY',
  'INVALID_PLACEMENT',
  'NOT_YOUR_TURN',
  'ALREADY_SHOT',
  'INVALID_COORDINATES',
  'CONFLICT',
  'INTERNAL',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiError {
  code: ErrorCode;
  message: string;
}

export type ApiResponse<T> = { ok: true; data: T } | { ok: false; error: ApiError };

// ---- Corps de requête ----
export interface CreateGameRequest {
  name: string;
}
export interface JoinGameRequest {
  gameId: string;
  /** Requis sauf en mode `preview`. */
  name?: string;
  /** `true` : ne rejoint pas, renvoie seulement les infos publiques (pseudo de l'hôte, statut). */
  preview?: boolean;
}
export interface PlaceShipsRequest {
  gameId: string;
  ships: ShipPlacement[];
}
export interface FireShotRequest {
  gameId: string;
  x: number;
  y: number;
}
export interface GameIdRequest {
  gameId: string;
}

// ---- Réponses ----
export interface CreateGameResponse {
  gameId: string;
}
export type JoinGameResponse =
  | { joined: true; gameId: string; slot: 1 | 2; status: GameStatus }
  | { joined: false; gameId: string; hostName: string; status: 'waiting' };
export interface PlaceShipsResponse {
  ready: true;
  status: GameStatus;
}
export interface FireShotResponse {
  seq: number;
  x: number;
  y: number;
  result: ShotResult;
  sunkShipType: ShipType | null;
  sunkShipCells: Cell[] | null;
  gameOver: boolean;
  /** `true` si ce tir avait déjà été enregistré (double-clic) : réponse rejouée. */
  replayed: boolean;
}
export interface ForfeitGameResponse {
  status: 'abandoned';
  winnerId: string | null;
}
export interface RematchResponse {
  gameId: string;
}
