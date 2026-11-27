import { Query, type TablesDB } from 'node-appwrite';
import { DATABASE_ID, TABLES } from '@shared/index.js';
import { defineFunction } from '../../lib/runtime.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MAX_GAMES_PER_RUN = 500;

async function purgeGame(db: TablesDB, gameId: string) {
  for (const tableId of [TABLES.shots, TABLES.boards]) {
    await db.deleteRows({ databaseId: DATABASE_ID, tableId, queries: [Query.equal('gameId', gameId)] });
  }
  await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.games, rowId: gameId });
}

/**
 * Planifiée toutes les heures. Supprime, avec leurs plateaux et leurs tirs :
 * - les parties `waiting` de plus de 24 h ;
 * - les parties sans activité depuis plus de 7 jours : terminées, abandonnées, ou laissées en cours de route.
 */
export default defineFunction<{ deleted: number }>(
  'cleanup',
  async ({ db, log, error }) => {
    const now = Date.now();
    const iso = (ms: number) => new Date(now - ms).toISOString();
    const filters = [
      [Query.equal('status', 'waiting'), Query.lessThan('$createdAt', iso(DAY))],
      [Query.lessThan('$updatedAt', iso(7 * DAY))],
    ];

    let deleted = 0;
    for (const queries of filters) {
      while (deleted < MAX_GAMES_PER_RUN) {
        const { rows } = await db.listRows({
          databaseId: DATABASE_ID,
          tableId: TABLES.games,
          queries: [...queries, Query.select(['$id']), Query.limit(50)],
        });
        if (rows.length === 0) break;
        for (const row of rows) {
          try {
            await purgeGame(db, row.$id);
            deleted++;
          } catch (e) {
            error(`suppression de ${row.$id} impossible : ${String(e)}`);
            return { deleted };
          }
        }
      }
    }
    log(`${deleted} partie(s) supprimée(s)`);
    return { deleted };
  },
  { requireUser: false, rateLimit: false },
);
