/**
 * Test d'intégration de bout en bout contre l'instance Appwrite réelle.
 * Lancer avec `npm run test:e2e` (les functions doivent être déployées).
 *
 * Joueurs : A (hôte), B et D (se disputent la 2e place), C (tiers qui connaît le gameId).
 */
import { describe, expect, it } from 'vitest';
import { Query, type Models } from 'node-appwrite';
import {
  DATABASE_ID,
  FUNCTIONS,
  TABLES,
  boardRowId,
  shotRowId,
  type FireShotResponse,
  type GameData,
  type JoinGameResponse,
  type ShipPlacement,
  type ShotData,
} from '@shared/index.js';
import { denied, errorCode, expectOk, listen, newPlayer, sleep, type Listener, type Player } from './helpers.js';

type GameRow = Models.Row & GameData;

// Flotte de A : colonnes 0–4 des lignes paires. Flotte de B : colonnes 5–9 des lignes paires.
const fleetAt = (x0: number): ShipPlacement[] => [
  { type: 'carrier', x: x0, y: 0, orientation: 'H' },
  { type: 'cruiser', x: x0, y: 2, orientation: 'H' },
  { type: 'destroyer', x: x0, y: 4, orientation: 'H' },
  { type: 'submarine', x: x0, y: 6, orientation: 'H' },
  { type: 'torpedo', x: x0, y: 8, orientation: 'H' },
];
const SIZES = { carrier: 5, cruiser: 4, destroyer: 3, submarine: 3, torpedo: 2 } as const;
const cellsOf = (fleet: ShipPlacement[]) =>
  fleet.flatMap((s) => Array.from({ length: SIZES[s.type] }, (_, i) => ({ x: s.x + i, y: s.y })));

const getGame = (p: Player, gameId: string) =>
  p.db.getRow<GameRow>({ databaseId: DATABASE_ID, tableId: TABLES.games, rowId: gameId });

describe('partie complète et tentatives de triche', { timeout: 300_000 }, () => {
  it('se déroule de bout en bout en respectant toutes les règles de sécurité', async () => {
    const [A, B0, D0, C] = (await Promise.all(['A', 'B', 'D', 'C'].map(newPlayer))) as [Player, Player, Player, Player];
    const log = (m: string) => console.log(`  · ${m}`);

    // ------------------------------------------------------------------ création
    const bad = await A.call(FUNCTIONS.createGame, { name: ' x ' });
    expect(errorCode(bad)).toBe('INVALID_NAME');

    const { gameId } = expectOk(
      await A.call<{ gameId: string }>(FUNCTIONS.createGame, { name: '  Alice <b>  ' }),
      'create-game',
    );
    const created = await getGame(A, gameId);
    expect(created.status).toBe('waiting');
    expect(created.player1Name).toBe('Alice b');
    expect(created.player1Id).toBe(A.userId);
    log(`partie ${gameId} créée`);

    // Un tiers ne voit rien
    expect(await denied(() => getGame(C, gameId))).toBe(404);
    const thirdList = await C.db.listRows({
      databaseId: DATABASE_ID,
      tableId: TABLES.games,
      queries: [Query.limit(100)],
    });
    expect(thirdList.rows.find((r) => r.$id === gameId)).toBeUndefined();

    // Aperçu sans rejoindre
    const preview = expectOk(await B0.call<JoinGameResponse>(FUNCTIONS.joinGame, { gameId, preview: true }), 'preview');
    expect(preview).toMatchObject({ joined: false, hostName: 'Alice b', status: 'waiting' });
    expect(errorCode(await B0.call(FUNCTIONS.joinGame, { gameId: 'inexistant123' }))).toBe('GAME_NOT_FOUND');
    expect(errorCode(await B0.call(FUNCTIONS.joinGame, { gameId: '../../etc' }))).toBe('BAD_REQUEST');

    // ------------------------------------------------------------------ écritures directes interdites
    for (const op of [
      () =>
        A.db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.games, rowId: gameId, data: { winnerId: A.userId } }),
      () => A.db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.games, rowId: gameId }),
      () =>
        A.db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.games,
          rowId: 'forged',
          data: { status: 'finished', player1Id: A.userId, player1Name: 'x' },
        }),
      () =>
        A.db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.shots,
          rowId: 'forged',
          data: { gameId, shooterId: A.userId, x: 0, y: 0, result: 'sunk', seq: 1 },
        }),
      () =>
        A.db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.boards,
          rowId: 'forged',
          data: { gameId, playerId: A.userId, ships: '[]' },
        }),
    ]) {
      expect([401, 403, 404]).toContain(await denied(op));
    }
    log('écritures directes refusées');

    // ------------------------------------------------------------------ placement de A pendant l'attente
    const overlap = fleetAt(0).map((s) => (s.type === 'torpedo' ? { ...s, x: 1, y: 0, orientation: 'V' as const } : s));
    expect(errorCode(await A.call(FUNCTIONS.placeShips, { gameId, ships: overlap }))).toBe('INVALID_PLACEMENT');
    expect(errorCode(await A.call(FUNCTIONS.placeShips, { gameId, ships: fleetAt(0).slice(0, 4) }))).toBe(
      'INVALID_PLACEMENT',
    );
    expect(errorCode(await A.call(FUNCTIONS.placeShips, { gameId, ships: fleetAt(6) }))).toBe('INVALID_PLACEMENT'); // sort de la grille

    // Abonnements Realtime avant que les plateaux n'existent
    const channels = [
      `databases.${DATABASE_ID}.collections.${TABLES.boards}.documents`,
      `tablesdb.${DATABASE_ID}.tables.${TABLES.boards}.rows`,
      `tablesdb.${DATABASE_ID}.tables.${TABLES.shots}.rows`,
      `tablesdb.${DATABASE_ID}.tables.${TABLES.games}.rows.${gameId}`,
    ];
    const rtA = await listen(A.session, channels);
    const rtC = await listen(C.session, channels);

    const placedA = expectOk(
      await A.call(FUNCTIONS.placeShips, { gameId, ships: fleetAt(0).map((s) => ({ ...s, cells: [[9, 9]] })) }),
      'place A',
    );
    expect(placedA).toMatchObject({ ready: true, status: 'waiting' });
    expect(errorCode(await A.call(FUNCTIONS.placeShips, { gameId, ships: fleetAt(0) }))).toBe('ALREADY_READY');

    // ------------------------------------------------------------------ course pour rejoindre
    const [rB, rD] = await Promise.all([
      B0.call<JoinGameResponse>(FUNCTIONS.joinGame, { gameId, name: 'Bob' }),
      D0.call<JoinGameResponse>(FUNCTIONS.joinGame, { gameId, name: 'Dave' }),
    ]);
    const outcomes = [errorCode(rB), errorCode(rD)].sort();
    expect(outcomes).toEqual(['GAME_FULL', 'OK']);
    const [B, D] = rB.ok ? [B0, D0] : [D0, B0];
    log(`course pour rejoindre : ${B.label} gagne, ${D.label} reçoit GAME_FULL`);

    let game = await getGame(B, gameId);
    expect(game.status).toBe('placing');
    expect(game.player2Id).toBe(B.userId);
    expect(errorCode(await D.call(FUNCTIONS.joinGame, { gameId, name: 'Dave' }))).toBe('GAME_FULL');
    expect(errorCode(await D.call(FUNCTIONS.joinGame, { gameId, preview: true }))).toBe('GAME_FULL');
    expect(await denied(() => getGame(D, gameId))).toBe(404);
    // Rejoindre à nouveau quand on est déjà joueur : on retrouve sa place
    expect(
      expectOk(await B.call<JoinGameResponse>(FUNCTIONS.joinGame, { gameId, name: 'Bob' }), 'rejoin'),
    ).toMatchObject({ joined: true, slot: 2 });
    expect(expectOk(await A.call<JoinGameResponse>(FUNCTIONS.joinGame, { gameId }), 'rejoin A')).toMatchObject({
      joined: true,
      slot: 1,
    });

    const rtB = await listen(B.session, channels);

    // ------------------------------------------------------------------ le plateau de A est secret
    expect(
      await denied(() =>
        B.db.getRow({ databaseId: DATABASE_ID, tableId: TABLES.boards, rowId: boardRowId(gameId, 1) }),
      ),
    ).toBe(404);
    const visibleToB = await B.db.listRows({
      databaseId: DATABASE_ID,
      tableId: TABLES.boards,
      queries: [Query.equal('gameId', gameId)],
    });
    expect(visibleToB.rows).toHaveLength(0);

    // Identité forgée dans le corps : ignorée
    const placedB = expectOk(
      await B.call(FUNCTIONS.placeShips, { gameId, ships: fleetAt(5), userId: A.userId, playerId: A.userId }),
      'place B',
    );
    expect(placedB).toMatchObject({ ready: true, status: 'playing' });
    const boardB = await B.db.getRow({ databaseId: DATABASE_ID, tableId: TABLES.boards, rowId: boardRowId(gameId, 2) });
    expect(boardB.playerId).toBe(B.userId);
    expect(
      await denied(() =>
        B.db.updateRow<Models.Row & { ships: string }>({
          databaseId: DATABASE_ID,
          tableId: TABLES.boards,
          rowId: boardB.$id,
          data: { ships: '[]' },
        }),
      ),
    ).toBe(401);
    expect(
      await denied(() =>
        A.db.getRow({ databaseId: DATABASE_ID, tableId: TABLES.boards, rowId: boardRowId(gameId, 2) }),
      ),
    ).toBe(404);
    expect(
      (
        await A.db.listRows({
          databaseId: DATABASE_ID,
          tableId: TABLES.boards,
          queries: [Query.equal('gameId', gameId)],
        })
      ).rows.map((r) => r.$id),
    ).toEqual([boardRowId(gameId, 1)]);
    expect(
      await denied(() =>
        C.db.getRow({ databaseId: DATABASE_ID, tableId: TABLES.boards, rowId: boardRowId(gameId, 1) }),
      ),
    ).toBe(404);
    log('plateaux illisibles pour l’adversaire et les tiers');

    game = await getGame(A, gameId);
    expect(game.status).toBe('playing');
    expect([A.userId, B.userId]).toContain(game.currentTurn);

    // ------------------------------------------------------------------ combat
    const byId = new Map([
      [A.userId, A],
      [B.userId, B],
    ]);
    const targets = new Map<string, Array<{ x: number; y: number }>>([
      [A.userId, cellsOf(fleetAt(5))], // A coule tout
      [B.userId, Array.from({ length: 50 }, (_, i) => ({ x: i % 10, y: 2 * Math.floor(i / 10) + 1 }))], // B tire dans l'eau
    ]);
    let checkedCheats = false;
    let checkedConcurrentCells = false;
    let finished = false;

    for (let turn = 0; turn < 80 && !finished; turn++) {
      game = await getGame(A, gameId);
      if (game.status !== 'playing') break;
      const shooter = byId.get(game.currentTurn!)!;
      const waiting = shooter === A ? B : A;
      const list = targets.get(shooter.userId)!;

      if (!checkedCheats) {
        checkedCheats = true;
        expect(errorCode(await waiting.call(FUNCTIONS.fireShot, { gameId, x: 9, y: 9 }))).toBe('NOT_YOUR_TURN');
        expect(errorCode(await shooter.call(FUNCTIONS.fireShot, { gameId, x: 10, y: 0 }))).toBe('INVALID_COORDINATES');
        expect(errorCode(await shooter.call(FUNCTIONS.fireShot, { gameId, x: '1', y: 0 }))).toBe('INVALID_COORDINATES');
        expect(errorCode(await C.call(FUNCTIONS.fireShot, { gameId, x: 0, y: 0 }))).toBe('NOT_A_PLAYER');

        // Double-clic : deux appels simultanés sur la même case → un seul tir enregistré
        const t = list.shift()!;
        const [s1, s2] = await Promise.all([
          shooter.call<FireShotResponse>(FUNCTIONS.fireShot, { gameId, ...t }),
          shooter.call<FireShotResponse>(FUNCTIONS.fireShot, { gameId, ...t }),
        ]);
        const oks = [s1, s2].filter((r) => r.ok);
        expect(oks.length).toBeGreaterThanOrEqual(1);
        for (const r of [s1, s2])
          if (!r.ok) expect(['NOT_YOUR_TURN', 'ALREADY_SHOT', 'CONFLICT']).toContain(r.error.code);
        const g = await getGame(A, gameId);
        expect(g.shotCount).toBe(1);
        const shots = await A.db.listRows({
          databaseId: DATABASE_ID,
          tableId: TABLES.shots,
          queries: [Query.equal('gameId', gameId)],
        });
        expect(shots.total).toBe(1);
        log(`double-clic : réponses ${errorCode(s1)}/${errorCode(s2)}, ${shots.total} tir enregistré`);

        // Retirer sur la même case plus tard → ALREADY_SHOT (quand c'est de nouveau son tour)
        targets.set(`retry:${shooter.userId}`, [t]);
        continue;
      }

      const retry = targets.get(`retry:${shooter.userId}`);
      if (retry?.length) {
        expect(errorCode(await shooter.call(FUNCTIONS.fireShot, { gameId, ...retry[0]! }))).toBe('ALREADY_SHOT');
        targets.delete(`retry:${shooter.userId}`);
        log('second tir sur la même case refusé (ALREADY_SHOT)');
      }

      if (!checkedConcurrentCells && list.length > 2) {
        checkedConcurrentCells = true;
        const [t1, t2] = [list[0]!, list[1]!];
        const rs = await Promise.all([
          shooter.call<FireShotResponse>(FUNCTIONS.fireShot, { gameId, ...t1 }),
          shooter.call<FireShotResponse>(FUNCTIONS.fireShot, { gameId, ...t2 }),
        ]);
        const okIdx = rs.findIndex((r) => r.ok);
        expect(rs.filter((r) => r.ok)).toHaveLength(1);
        expect(['NOT_YOUR_TURN', 'CONFLICT']).toContain(errorCode(rs[1 - okIdx]!));
        list.splice(okIdx, 1);
        log(`deux cases différentes en même temps : un seul tir accepté (${errorCode(rs[1 - okIdx]!)})`);
        finished = rs[okIdx]!.ok && (rs[okIdx] as { data: FireShotResponse }).data.gameOver;
        continue;
      }

      const t = list.shift()!;
      const r = expectOk(
        await shooter.call<FireShotResponse>(FUNCTIONS.fireShot, { gameId, ...t }),
        `tir ${shooter.label}`,
      );
      if (r.result === 'sunk') {
        expect(r.sunkShipType).toBeTruthy();
        expect(r.sunkShipCells?.length).toBe(SIZES[r.sunkShipType!]);
      }
      finished = r.gameOver;
    }

    game = await getGame(B, gameId);
    expect(game.status).toBe('finished');
    expect(game.winnerId).toBe(A.userId);
    expect(game.currentTurn).toBeNull();
    log(`victoire de A en ${game.shotCount} coups`);

    const allShots = await B.db.listRows<Models.Row & ShotData>({
      databaseId: DATABASE_ID,
      tableId: TABLES.shots,
      queries: [Query.equal('gameId', gameId), Query.orderAsc('seq'), Query.limit(200)],
    });
    expect(allShots.total).toBe(game.shotCount);
    expect(allShots.rows.map((s) => s.seq)).toEqual(Array.from({ length: game.shotCount }, (_, i) => i + 1));
    expect(allShots.rows.filter((s) => s.result === 'sunk')).toHaveLength(5);
    expect(allShots.rows.filter((s) => s.result === 'miss').every((s) => s.sunkShipCells === null)).toBe(true);
    expect(
      (
        await C.db.listRows({
          databaseId: DATABASE_ID,
          tableId: TABLES.shots,
          queries: [Query.equal('gameId', gameId)],
        })
      ).total,
    ).toBe(0);
    expect(
      await denied(() => C.db.getRow({ databaseId: DATABASE_ID, tableId: TABLES.shots, rowId: shotRowId(gameId, 1) })),
    ).toBe(404);

    expect(errorCode(await A.call(FUNCTIONS.fireShot, { gameId, x: 9, y: 9 }))).toBe('INVALID_STATUS');
    expect(errorCode(await B.call(FUNCTIONS.forfeitGame, { gameId }))).toBe('INVALID_STATUS');

    // ------------------------------------------------------------------ révélation de fin de partie
    const revealedToB = await B.db.getRow({
      databaseId: DATABASE_ID,
      tableId: TABLES.boards,
      rowId: boardRowId(gameId, 1),
    });
    expect(revealedToB.playerId).toBe(A.userId);
    expect(
      await denied(() =>
        C.db.getRow({ databaseId: DATABASE_ID, tableId: TABLES.boards, rowId: boardRowId(gameId, 1) }),
      ),
    ).toBe(404);
    log('plateaux révélés aux deux joueurs, toujours invisibles pour le tiers');

    // ------------------------------------------------------------------ Realtime
    await sleep(1500);
    /** Plateaux dont le joueur a reçu un événement AVANT l'événement « partie terminée ». */
    const boardsSeenBeforeEnd = (l: Listener) => {
      const end = l.events.findIndex((e) => e.payload.$id === gameId && e.payload.status === 'finished');
      expect(end).toBeGreaterThan(-1);
      return [
        ...new Set(
          l.events
            .slice(0, end)
            .filter((e) => e.channels.some((c) => c.includes(`.${TABLES.boards}.`)))
            .map((e) => e.payload.$id as string),
        ),
      ];
    };
    if (process.env.E2E_DEBUG) {
      for (const [n, l] of [
        ['A', rtA],
        ['B', rtB],
        ['C', rtC],
      ] as const) {
        console.log(
          n,
          l.events.map(
            (e) => `${e.events.find((x) => x.startsWith('tablesdb')) ?? e.events[0]} ${String(e.payload.$id)}`,
          ),
        );
      }
    }
    // Pendant la partie, chaque joueur n'a reçu d'événement QUE pour son propre plateau.
    expect(boardsSeenBeforeEnd(rtA)).toEqual([boardRowId(gameId, 1)]);
    expect(boardsSeenBeforeEnd(rtB)).toEqual([boardRowId(gameId, 2)]);
    const shotEvents = (l: Listener) =>
      new Set(
        l.events
          .filter((e) => e.payload.gameId === gameId && typeof e.payload.seq === 'number')
          .map((e) => e.payload.seq),
      );
    expect(shotEvents(rtA).size).toBe(game.shotCount);
    expect(shotEvents(rtB).size).toBe(game.shotCount);
    expect(rtA.events.some((e) => e.payload.$id === gameId && e.payload.status === 'finished')).toBe(true);
    expect(rtC.events).toHaveLength(0);
    log(`Realtime : A ${rtA.events.length} évts, B ${rtB.events.length} évts, tiers 0`);

    // ------------------------------------------------------------------ revanche (demandes simultanées)
    const [m1, m2] = await Promise.all([
      A.call<{ gameId: string }>(FUNCTIONS.rematch, { gameId }),
      B.call<{ gameId: string }>(FUNCTIONS.rematch, { gameId }),
    ]);
    const rematchId = expectOk(m1, 'rematch A').gameId;
    expect(expectOk(m2, 'rematch B').gameId).toBe(rematchId);
    expect((await getGame(A, gameId)).rematchGameId).toBe(rematchId);
    await sleep(800);
    expect(rtB.events.some((e) => e.payload.$id === gameId && e.payload.rematchGameId === rematchId)).toBe(true);
    const rematch = await getGame(B, rematchId);
    expect(rematch.status).toBe('placing');
    expect(new Set([rematch.player1Id, rematch.player2Id])).toEqual(new Set([A.userId, B.userId]));
    expect(await denied(() => getGame(C, rematchId))).toBe(404);
    expect(errorCode(await C.call(FUNCTIONS.rematch, { gameId }))).toBe('NOT_A_PLAYER');
    log(`revanche ${rematchId} : même partie pour les deux demandes, invitation reçue en temps réel`);

    // ------------------------------------------------------------------ abandon
    expect(errorCode(await C.call(FUNCTIONS.forfeitGame, { gameId: rematchId }))).toBe('NOT_A_PLAYER');
    expectOk(await A.call(FUNCTIONS.placeShips, { gameId: rematchId, ships: fleetAt(0) }), 'place rematch');
    const ff = expectOk(await B.call(FUNCTIONS.forfeitGame, { gameId: rematchId }), 'forfeit');
    expect(ff).toEqual({ status: 'abandoned', winnerId: A.userId });
    expect(expectOk(await B.call(FUNCTIONS.forfeitGame, { gameId: rematchId }), 'forfeit bis')).toEqual(ff);
    expect(errorCode(await A.call(FUNCTIONS.placeShips, { gameId: rematchId, ships: fleetAt(0) }))).toBe(
      'INVALID_STATUS',
    );
    // B n'avait pas de plateau ; celui de A lui devient lisible après l'abandon.
    const aSlot = rematch.player1Id === A.userId ? 1 : 2;
    expect(
      (await B.db.getRow({ databaseId: DATABASE_ID, tableId: TABLES.boards, rowId: boardRowId(rematchId, aSlot) }))
        .playerId,
    ).toBe(A.userId);
    log('abandon : victoire de l’adversaire, idempotent');

    // ------------------------------------------------------------------ limite de débit
    const burst = await Promise.all(Array.from({ length: 12 }, () => C.call(FUNCTIONS.forfeitGame, { gameId })));
    const limited = burst.filter((r) => errorCode(r) === 'RATE_LIMITED').length;
    const platform = burst.filter((r) => !r.ok && (r.error.code as string) === 'PLATFORM');
    log(`rafale de 12 appels : ${limited} RATE_LIMITED, ${platform.length} refusés par la plateforme`);
    for (const r of platform.slice(0, 2)) if (!r.ok) log(`  plateforme : ${r.error.message.slice(0, 200)}`);
    expect(limited).toBeGreaterThan(0);

    rtA.close();
    rtB.close();
    rtC.close();
  });
});
