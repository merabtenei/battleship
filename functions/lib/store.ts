import { AppwriteException, Permission, Role, type Models, type TablesDB } from 'node-appwrite';
import { DATABASE_ID, TABLES, boardRowId, isValidId, type GameData, type PlayerSlot } from '@shared/index.js';
import { GameError, RetryableConflict, fail } from './errors.js';

export type GameRow = Models.Row & GameData;

export function requireGameId(body: Record<string, unknown>): string {
  const { gameId } = body;
  if (!isValidId(gameId)) fail('BAD_REQUEST', 'gameId invalide');
  return gameId as string;
}

export const isNotFound = (e: unknown) => e instanceof AppwriteException && e.code === 404;
export const isConflict = (e: unknown) => e instanceof AppwriteException && e.code === 409;

export async function loadGame(db: TablesDB, gameId: string): Promise<GameRow> {
  try {
    return await db.getRow<GameRow>({ databaseId: DATABASE_ID, tableId: TABLES.games, rowId: gameId });
  } catch (e) {
    if (isNotFound(e)) fail('GAME_NOT_FOUND', 'Partie introuvable');
    throw e;
  }
}

export function slotOf(game: GameData, userId: string): PlayerSlot | null {
  if (game.player1Id === userId) return 1;
  if (game.player2Id && game.player2Id === userId) return 2;
  return null;
}

export function requireSlot(game: GameData, userId: string): PlayerSlot {
  const slot = slotOf(game, userId);
  if (!slot) fail('NOT_A_PLAYER', 'Tu ne fais pas partie de cette partie');
  return slot as PlayerSlot;
}

export function opponentOf(game: GameData, slot: PlayerSlot): string | null {
  return slot === 1 ? game.player2Id : game.player1Id;
}

/** Lecture de la partie réservée à ses joueurs. */
export function gamePermissions(player1Id: string, player2Id: string | null): string[] {
  const perms = [Permission.read(Role.user(player1Id))];
  if (player2Id) perms.push(Permission.read(Role.user(player2Id)));
  return perms;
}

/**
 * Exécute des écritures dans une transaction TablesDB, puis la valide.
 *
 * Contrat d'utilisation (contrainte d'Appwrite 1.9.0, vérifiée sur l'instance) : au plus UNE ligne par table
 * dans une même transaction, sinon le commit échoue systématiquement en conflit.
 *
 * Toute erreur 409 (conflit de transaction, ID déjà pris, index unique) devient `RetryableConflict`.
 */
export async function inTransaction(db: TablesDB, stage: (transactionId: string) => Promise<void>) {
  const tx = await db.createTransaction({ ttl: 60 });
  try {
    await stage(tx.$id);
    await db.updateTransaction({ transactionId: tx.$id, commit: true });
  } catch (e) {
    await db.updateTransaction({ transactionId: tx.$id, rollback: true }).catch(() => undefined);
    if (isConflict(e) || e instanceof RetryableConflict) throw new RetryableConflict(String(e));
    throw e;
  }
}

/**
 * Stratégie anti-course : une mise à jour mise en attente dans une transaction n'est protégée que contre les écritures
 * postérieures à sa mise en attente. On relit donc la partie juste après : si elle a changé depuis la lecture
 * initiale, on abandonne et on recommence avec l'état frais.
 */
export async function stageGameUpdate(
  db: TablesDB,
  transactionId: string,
  game: GameRow,
  data: Partial<GameData>,
  permissions?: string[],
) {
  await db.updateRow({
    databaseId: DATABASE_ID,
    tableId: TABLES.games,
    rowId: game.$id,
    data,
    ...(permissions ? { permissions } : {}),
    transactionId,
  });
  const fresh = await loadGame(db, game.$id);
  if (fresh.$updatedAt !== game.$updatedAt) throw new RetryableConflict('partie modifiée entre-temps');
}

/** Relit l'état et rejoue l'opération en cas de conflit concurrent. */
export async function withRetries<T>(fn: (attempt: number) => Promise<T>, attempts = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn(i);
    } catch (e) {
      if (!(e instanceof RetryableConflict)) throw e;
      last = e;
      await new Promise((r) => setTimeout(r, 30 + Math.random() * 70 * (i + 1)));
    }
  }
  throw last instanceof GameError ? last : new RetryableConflict('trop de conflits');
}

/**
 * Fin de partie : chaque joueur obtient la lecture des deux plateaux (révélation).
 * Hors transaction (deux lignes de la même table) mais idempotent : rejouable sans risque.
 */
export async function revealBoards(db: TablesDB, game: GameData & { $id: string }, log: (m: string) => void) {
  if (!game.player2Id) return;
  const permissions = gamePermissions(game.player1Id, game.player2Id);
  for (const slot of [1, 2] as const) {
    const rowId = boardRowId(game.$id, slot);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.boards, rowId, permissions });
        break;
      } catch (e) {
        if (isNotFound(e)) break; // ce joueur n'avait pas encore placé sa flotte
        if (attempt === 2) log(`révélation du plateau ${rowId} impossible : ${String(e)}`);
      }
    }
  }
}

/** Vrai si les deux plateaux existants sont déjà lisibles par les deux joueurs. */
export async function boardsRevealed(db: TablesDB, game: GameData & { $id: string }): Promise<boolean> {
  if (!game.player2Id) return true;
  const expected = gamePermissions(game.player1Id, game.player2Id);
  for (const slot of [1, 2] as const) {
    try {
      const row = await db.getRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.boards,
        rowId: boardRowId(game.$id, slot),
      });
      if (!expected.every((p) => row.$permissions.includes(p))) return false;
    } catch (e) {
      if (!isNotFound(e)) throw e;
    }
  }
  return true;
}
