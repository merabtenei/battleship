import { ID } from 'node-appwrite';
import { DATABASE_ID, TABLES, sanitizeName, type CreateGameResponse, type GameData } from '@shared/index.js';
import { fail } from '../../lib/errors.js';
import { defineFunction } from '../../lib/runtime.js';
import { gamePermissions } from '../../lib/store.js';

/** `{ name }` → crée une partie en attente dont l'appelant est le joueur 1. */
export default defineFunction<CreateGameResponse>('create-game', async ({ userId, body, db, log }) => {
  const name = sanitizeName(body.name) ?? fail('INVALID_NAME', 'Pseudo invalide (2 à 20 caractères)');

  const data: GameData = {
    status: 'waiting',
    player1Id: userId,
    player1Name: name,
    player2Id: null,
    player2Name: null,
    player1Ready: false,
    player2Ready: false,
    currentTurn: null,
    winnerId: null,
    shotCount: 0,
    lastShot: null,
    rematchGameId: null,
  };

  const row = await db.createRow({
    databaseId: DATABASE_ID,
    tableId: TABLES.games,
    rowId: ID.unique(),
    data,
    permissions: gamePermissions(userId, null),
  });
  log(`partie ${row.$id} créée`);
  return { gameId: row.$id };
});
