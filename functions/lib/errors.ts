import type { ErrorCode } from '@shared/index.js';

const STATUS: Partial<Record<ErrorCode, number>> = {
  BAD_REQUEST: 400,
  INVALID_NAME: 400,
  INVALID_PLACEMENT: 400,
  INVALID_COORDINATES: 400,
  UNAUTHENTICATED: 401,
  NOT_A_PLAYER: 403,
  GAME_NOT_FOUND: 404,
  GAME_FULL: 409,
  INVALID_STATUS: 409,
  ALREADY_READY: 409,
  NOT_YOUR_TURN: 409,
  ALREADY_SHOT: 409,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

/** Erreur métier : renvoyée telle quelle au client avec un code stable. */
export class GameError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
  get status(): number {
    return STATUS[this.code] ?? 400;
  }
}

/** Conflit transitoire (transaction refusée, ligne modifiée entre-temps) : on relit et on réessaie. */
export class RetryableConflict extends Error {}

export const fail = (code: ErrorCode, message: string): never => {
  throw new GameError(code, message);
};
