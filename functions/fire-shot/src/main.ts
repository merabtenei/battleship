import { Query, type Models } from 'node-appwrite';
import {
  DATABASE_ID,
  EXTRA_TURN_ON_HIT,
  TABLES,
  boardRowId,
  isCoord,
  parseCells,
  parseShips,
  resolveShot,
  shotRowId,
  type BoardData,
  type FireShotResponse,
  type LastShot,
  type ShipType,
  type ShotData,
} from '@shared/index.js';
import { fail } from '../../lib/errors.js';
import { defineFunction } from '../../lib/runtime.js';
import {
  gamePermissions,
  inTransaction,
  isNotFound,
  loadGame,
  opponentOf,
  requireGameId,
  requireSlot,
  revealBoards,
  stageGameUpdate,
  withRetries,
} from '../../lib/store.js';

type ShotRow = Models.Row & ShotData;

const toResponse = (s: ShotData, gameOver: boolean, replayed: boolean): FireShotResponse => ({
  seq: s.seq,
  x: s.x,
  y: s.y,
  result: s.result,
  sunkShipType: s.sunkShipType,
  sunkShipCells: s.sunkShipCells ? parseCells(s.sunkShipCells) : null,
  gameOver,
  replayed,
});

/**
 * `{ gameId, x, y }` → tir qui fait autorité.
 *
 * Atomicité : le tir (ID `<gameId>-s<seq>`) et la mise à jour de la partie sont validés dans une même transaction.
 * Deux tirs concurrents pour le même tour visent le même `seq` : un seul peut être validé.
 * Idempotence : un double-clic sur la même case renvoie le tir déjà enregistré (`replayed: true`).
 */
export default defineFunction<FireShotResponse>('fire-shot', async ({ userId, body, db, log }) => {
  const gameId = requireGameId(body);
  const { x, y } = body;
  if (!isCoord(x) || !isCoord(y)) fail('INVALID_COORDINATES', 'Coordonnées hors de la grille');
  const cx = x as number;
  const cy = y as number;

  return withRetries(async () => {
    const game = await loadGame(db, gameId);
    const slot = requireSlot(game, userId);

    const { rows: myShots } = await db.listRows<ShotRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.shots,
      queries: [Query.equal('gameId', gameId), Query.equal('shooterId', userId), Query.limit(100)],
    });
    const existing = myShots.find((s) => s.x === cx && s.y === cy);
    if (existing) {
      // Dernier coup joué de la partie = double-clic ou réponse perdue : on rejoue la réponse.
      if (existing.seq === game.shotCount) {
        return toResponse(existing, game.status === 'finished', true);
      }
      fail('ALREADY_SHOT', 'Tu as déjà tiré sur cette case');
    }

    if (game.status !== 'playing') fail('INVALID_STATUS', "La partie n'est pas en cours");
    if (game.currentTurn !== userId) fail('NOT_YOUR_TURN', "Ce n'est pas ton tour");

    const opponentId = opponentOf(game, slot) as string;
    let board: Models.Row & BoardData;
    try {
      board = await db.getRow<Models.Row & BoardData>({
        databaseId: DATABASE_ID,
        tableId: TABLES.boards,
        rowId: boardRowId(gameId, slot === 1 ? 2 : 1),
      });
    } catch (e) {
      if (isNotFound(e)) throw new Error(`plateau adverse absent pour ${gameId}`);
      throw e;
    }
    const ships = parseShips(board.ships);
    if (ships.length === 0) throw new Error(`plateau adverse illisible pour ${gameId}`);

    const outcome = resolveShot(ships, myShots, cx, cy);
    const seq = game.shotCount + 1;
    const sunkShip: ShipType | null = outcome.result === 'sunk' && outcome.ship ? outcome.ship.type : null;
    const shot: ShotData = {
      gameId,
      shooterId: userId,
      x: cx,
      y: cy,
      result: outcome.result,
      sunkShipType: sunkShip,
      sunkShipCells: sunkShip && outcome.ship ? JSON.stringify(outcome.ship.cells) : null,
      seq,
    };
    const lastShot: LastShot = {
      by: userId,
      x: cx,
      y: cy,
      result: outcome.result,
      seq,
      ...(sunkShip ? { sunkShip } : {}),
    };
    const gameOver = outcome.fleetSunk;
    const keepTurn = EXTRA_TURN_ON_HIT && outcome.result !== 'miss';

    await inTransaction(db, async (tx) => {
      await db.createRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.shots,
        rowId: shotRowId(gameId, seq),
        data: shot,
        permissions: gamePermissions(game.player1Id, game.player2Id),
        transactionId: tx,
      });
      await stageGameUpdate(db, tx, game, {
        shotCount: seq,
        lastShot: JSON.stringify(lastShot),
        currentTurn: gameOver ? null : keepTurn ? userId : opponentId,
        ...(gameOver ? { status: 'finished' as const, winnerId: userId } : {}),
      });
    });

    if (gameOver) {
      log(`victoire de ${userId} dans ${gameId} au coup ${seq}`);
      await revealBoards(db, game, log);
    }
    return toResponse(shot, gameOver, false);
  });
});
