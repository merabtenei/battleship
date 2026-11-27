import type { ForfeitGameResponse } from '@shared/index.js';
import { fail } from '../../lib/errors.js';
import { defineFunction } from '../../lib/runtime.js';
import {
  inTransaction,
  loadGame,
  opponentOf,
  requireGameId,
  requireSlot,
  revealBoards,
  stageGameUpdate,
  withRetries,
} from '../../lib/store.js';

/** `{ gameId }` → l'appelant abandonne, l'adversaire (s'il existe) gagne. */
export default defineFunction<ForfeitGameResponse>('forfeit-game', async ({ userId, body, db, log }) => {
  const gameId = requireGameId(body);

  return withRetries(async () => {
    const game = await loadGame(db, gameId);
    const slot = requireSlot(game, userId);
    if (game.status === 'abandoned') return { status: 'abandoned', winnerId: game.winnerId };
    if (game.status === 'finished') fail('INVALID_STATUS', 'La partie est déjà terminée');

    const winnerId = opponentOf(game, slot);
    await inTransaction(db, (tx) =>
      stageGameUpdate(db, tx, game, { status: 'abandoned', winnerId, currentTurn: null }),
    );
    log(`${userId} abandonne ${gameId}`);
    await revealBoards(db, game, log);
    return { status: 'abandoned', winnerId };
  });
});
