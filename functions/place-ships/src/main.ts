import { randomInt } from 'node:crypto';
import { Permission, Role } from 'node-appwrite';
import {
  DATABASE_ID,
  TABLES,
  boardRowId,
  validateFleet,
  type BoardData,
  type GameData,
  type PlaceShipsResponse,
} from '@shared/index.js';
import { fail } from '../../lib/errors.js';
import { defineFunction } from '../../lib/runtime.js';
import { inTransaction, loadGame, requireGameId, requireSlot, stageGameUpdate, withRetries } from '../../lib/store.js';

/**
 * `{ gameId, ships }` → valide la flotte (règles de shared/), enregistre le plateau privé et passe le joueur « prêt ».
 * Quand les deux joueurs sont prêts : `playing` et premier joueur tiré au sort ici, côté serveur.
 */
export default defineFunction<PlaceShipsResponse>('place-ships', async ({ userId, body, db, log }) => {
  const gameId = requireGameId(body);
  const fleet = validateFleet(body.ships);
  if (!fleet.ok)
    fail('INVALID_PLACEMENT', `Placement invalide (${fleet.reason}${fleet.type ? ` : ${fleet.type}` : ''})`);
  const ships = fleet.ok ? fleet.ships : [];

  return withRetries(async () => {
    const game = await loadGame(db, gameId);
    const slot = requireSlot(game, userId);
    if (game.status !== 'waiting' && game.status !== 'placing') fail('INVALID_STATUS', 'Le placement est terminé');
    if (slot === 1 ? game.player1Ready : game.player2Ready) fail('ALREADY_READY', 'Ta flotte est déjà validée');

    const otherReady = slot === 1 ? game.player2Ready : game.player1Ready;
    const update: Partial<GameData> = slot === 1 ? { player1Ready: true } : { player2Ready: true };
    if (otherReady && game.player2Id) {
      update.status = 'playing';
      update.currentTurn = randomInt(2) === 0 ? game.player1Id : game.player2Id;
    }

    const board: BoardData = { gameId, playerId: userId, ships: JSON.stringify(ships) };
    await inTransaction(db, async (tx) => {
      // Plateau secret : lisible uniquement par son propriétaire.
      await db.upsertRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.boards,
        rowId: boardRowId(gameId, slot),
        data: board,
        permissions: [Permission.read(Role.user(userId))],
        transactionId: tx,
      });
      await stageGameUpdate(db, tx, game, update);
    });

    log(`joueur ${slot} prêt dans ${gameId}${update.status ? ' → playing' : ''}`);
    return { ready: true, status: update.status ?? game.status };
  });
});
