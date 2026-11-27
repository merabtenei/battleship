import { ExecutionMethod } from 'appwrite';
import {
  FUNCTIONS,
  type ApiResponse,
  type CreateGameResponse,
  type ErrorCode,
  type FireShotResponse,
  type ForfeitGameResponse,
  type JoinGameResponse,
  type PlaceShipsResponse,
  type RematchResponse,
  type ShipPlacement,
} from '@shared/index.js';
import { functions } from './appwrite';
import { t } from '../i18n';

export type ClientErrorCode = ErrorCode | 'NETWORK';

export class ApiCallError extends Error {
  constructor(
    public readonly code: ClientErrorCode,
    message: string,
  ) {
    super(message);
  }
  /** Message lisible, en français, à afficher. */
  get userMessage(): string {
    return t.errors[this.code] ?? this.message;
  }
}

/** Appel synchrone d'une function. L'identité est portée par la session, jamais par le corps. */
async function call<T>(functionId: string, body: object): Promise<T> {
  let raw: string;
  try {
    const execution = await functions.createExecution({
      functionId,
      body: JSON.stringify(body),
      async: false,
      method: ExecutionMethod.POST,
    });
    raw = execution.responseBody;
  } catch (e) {
    throw new ApiCallError('NETWORK', e instanceof Error ? e.message : String(e));
  }
  let parsed: ApiResponse<T>;
  try {
    parsed = JSON.parse(raw) as ApiResponse<T>;
  } catch {
    throw new ApiCallError('INTERNAL', 'Réponse illisible du serveur');
  }
  if (!parsed.ok) throw new ApiCallError(parsed.error.code, parsed.error.message);
  return parsed.data;
}

export const api = {
  createGame: (name: string) => call<CreateGameResponse>(FUNCTIONS.createGame, { name }),
  previewGame: (gameId: string) => call<JoinGameResponse>(FUNCTIONS.joinGame, { gameId, preview: true }),
  joinGame: (gameId: string, name: string) => call<JoinGameResponse>(FUNCTIONS.joinGame, { gameId, name }),
  /** Rejoue la vérification côté serveur (ex. révélation des plateaux) pour un joueur déjà inscrit. */
  resyncGame: (gameId: string) => call<JoinGameResponse>(FUNCTIONS.joinGame, { gameId }),
  placeShips: (gameId: string, ships: ShipPlacement[]) =>
    call<PlaceShipsResponse>(FUNCTIONS.placeShips, {
      gameId,
      ships: ships.map(({ type, x, y, orientation }) => ({ type, x, y, orientation })),
    }),
  fireShot: (gameId: string, x: number, y: number) => call<FireShotResponse>(FUNCTIONS.fireShot, { gameId, x, y }),
  forfeit: (gameId: string) => call<ForfeitGameResponse>(FUNCTIONS.forfeitGame, { gameId }),
  rematch: (gameId: string) => call<RematchResponse>(FUNCTIONS.rematch, { gameId }),
};

export function errorMessage(e: unknown): string {
  if (e instanceof ApiCallError) return e.userMessage;
  return t.errors.NETWORK;
}
