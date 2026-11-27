import { createHash } from 'node:crypto';
import { DATABASE_ID, TABLES, type GameData, type RematchResponse } from '@shared/index.js';
import { fail } from '../../lib/errors.js';
import { defineFunction } from '../../lib/runtime.js';
import { gamePermissions, isConflict, loadGame, requireGameId, requireSlot } from '../../lib/store.js';

/** ID déterministe de la revanche : deux demandes simultanées aboutissent à la même partie. */
const rematchId = (gameId: string) => 'r' + createHash('sha256').update(gameId).digest('hex').slice(0, 19);

/**
 * `{ gameId }` → nouvelle partie avec les mêmes joueurs (le demandeur devient joueur 1).
 * `rematchGameId` est renseigné sur l'ancienne partie : l'adversaire, abonné à celle-ci, reçoit l'invitation en temps réel.
 */
export default defineFunction<RematchResponse>('rematch', async ({ userId, body, db, log }) => {
  const gameId = requireGameId(body);
  const game = await loadGame(db, gameId);
  const slot = requireSlot(game, userId);
  if (game.status !== 'finished' && game.status !== 'abandoned') fail('INVALID_STATUS', "La partie n'est pas terminée");
  if (!game.player2Id || !game.player2Name) fail('INVALID_STATUS', 'Pas d’adversaire pour une revanche');
  if (game.rematchGameId) return { gameId: game.rematchGameId };

  const newId = rematchId(gameId);
  const me =
    slot === 1 ? { id: game.player1Id, name: game.player1Name } : { id: game.player2Id!, name: game.player2Name! };
  const other =
    slot === 1 ? { id: game.player2Id!, name: game.player2Name! } : { id: game.player1Id, name: game.player1Name };

  const data: GameData = {
    status: 'placing',
    player1Id: me.id,
    player1Name: me.name,
    player2Id: other.id,
    player2Name: other.name,
    player1Ready: false,
    player2Ready: false,
    currentTurn: null,
    winnerId: null,
    shotCount: 0,
    lastShot: null,
    rematchGameId: null,
  };

  // Deux écritures idempotentes (une transaction ne peut pas toucher deux lignes de `games` en 1.9.0).
  try {
    await db.createRow({
      databaseId: DATABASE_ID,
      tableId: TABLES.games,
      rowId: newId,
      data,
      permissions: gamePermissions(me.id, other.id),
    });
    log(`revanche ${newId} créée depuis ${gameId}`);
  } catch (e) {
    if (!isConflict(e)) throw e; // déjà créée par l'adversaire au même moment
  }
  await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.games, rowId: gameId, data: { rematchGameId: newId } });
  return { gameId: newId };
});
