import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppwriteException, Query, type Models, type RealtimeResponseEvent } from 'appwrite';
import {
  TABLES,
  parseShips,
  type BoardData,
  type FireShotResponse,
  type GameData,
  type PlacedShip,
  type PlayerSlot,
  type ShotData,
} from '@shared/index.js';
import { DATABASE_ID, realtime, tablesDB } from '../lib/appwrite';
import { ApiCallError, api } from '../lib/api';
import { onResync } from '../lib/connection';

export type GameRow = Models.Row & GameData;
export type ShotRow = Models.Row & ShotData;
type BoardRow = Models.Row & BoardData;

export type LoadState =
  | { kind: 'loading' }
  | { kind: 'not-found' }
  | { kind: 'full' }
  | { kind: 'preview'; hostName: string }
  | { kind: 'error'; message: string }
  | { kind: 'ready' };

/** Garde la version la plus récente d'une ligne (les événements peuvent arriver dans le désordre). */
function newer<T extends Models.Row>(prev: T | null, next: T): T {
  if (!prev || prev.$id !== next.$id) return next;
  return next.$updatedAt >= prev.$updatedAt ? next : prev;
}

function mergeShot(list: ShotRow[], shot: ShotRow): ShotRow[] {
  if (list.some((s) => s.seq === shot.seq)) return list;
  return [...list, shot].sort((a, b) => a.seq - b.seq);
}

const isNotFound = (e: unknown) => e instanceof AppwriteException && e.code === 404;

/** La fermeture recrée le socket du SDK : une erreur à ce moment-là est sans conséquence. */
const closeQuietly = (s: { close: () => Promise<void> }) => void s.close().catch(() => undefined);

/**
 * État complet d'une partie, toujours reconstruit depuis la base : au chargement, à la reconnexion,
 * au retour sur l'onglet, et dès qu'un trou est détecté dans la séquence des tirs.
 * Realtime ne sert qu'à appliquer les changements au fil de l'eau.
 */
export function useGame(gameId: string) {
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' });
  const [game, setGame] = useState<GameRow | null>(null);
  const [shots, setShots] = useState<ShotRow[]>([]);
  const [boards, setBoards] = useState<Record<string, PlacedShip[]>>({});
  const hasData = useRef(false);
  const inflight = useRef<Promise<void> | null>(null);
  const queued = useRef(false);

  const listShots = useCallback(async () => {
    const res = await tablesDB.listRows<ShotRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.shots,
      queries: [Query.equal('gameId', gameId), Query.orderAsc('seq'), Query.limit(200)],
    });
    return res.rows;
  }, [gameId]);

  const listBoards = useCallback(async () => {
    // Ne renvoie que les plateaux lisibles : le sien, et celui de l'adversaire après la fin de partie.
    const res = await tablesDB.listRows<BoardRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.boards,
      queries: [Query.equal('gameId', gameId), Query.limit(2)],
    });
    return Object.fromEntries(res.rows.map((b) => [b.playerId, parseShips(b.ships)]));
  }, [gameId]);

  const fetchOnce = useCallback(async () => {
    try {
      const g = await tablesDB.getRow<GameRow>({ databaseId: DATABASE_ID, tableId: TABLES.games, rowId: gameId });
      const [s, b] = await Promise.all([listShots(), listBoards()]);
      setGame((prev) => newer(prev, g));
      setShots(s);
      setBoards(b);
      hasData.current = true;
      setLoad({ kind: 'ready' });
    } catch (e) {
      if (!isNotFound(e)) {
        // Erreur réseau pendant une partie déjà chargée : on garde l'état affiché, la resynchro suivante corrigera.
        if (!hasData.current) setLoad({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
        return;
      }
      // La partie n'est pas lisible : soit on n'en fait pas (encore) partie, soit elle n'existe pas.
      try {
        const preview = await api.previewGame(gameId);
        if (preview.joined) {
          queued.current = true; // permission tout juste accordée : on relit
        } else {
          setLoad({ kind: 'preview', hostName: preview.hostName });
        }
      } catch (err) {
        if (err instanceof ApiCallError && err.code === 'GAME_FULL') setLoad({ kind: 'full' });
        else if (err instanceof ApiCallError && (err.code === 'GAME_NOT_FOUND' || err.code === 'BAD_REQUEST')) {
          setLoad({ kind: 'not-found' });
        } else setLoad({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
      }
    }
  }, [gameId, listShots, listBoards]);

  /** Recharge tout. Les appels concurrents sont fusionnés (un seul en vol, un seul en attente). */
  const reload = useCallback(async () => {
    if (inflight.current) {
      queued.current = true;
      return inflight.current;
    }
    inflight.current = (async () => {
      do {
        queued.current = false;
        await fetchOnce();
      } while (queued.current);
    })().finally(() => {
      inflight.current = null;
    });
    return inflight.current;
  }, [fetchOnce]);

  // Chargement initial. Changer de partie (revanche) remonte le composant via `key`, donc l'état repart de zéro.
  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => onResync(() => void reload()), [reload]);

  // ------------------------------------------------------------------ temps réel
  const isPlayer = load.kind === 'ready';
  useEffect(() => {
    if (!isPlayer) return;
    let closed = false;
    const subs: Array<{ close: () => Promise<void> }> = [];
    const base = `tablesdb.${DATABASE_ID}.tables`;
    const byGame = [Query.equal('gameId', gameId)];

    const start = async () => {
      const created = await Promise.all([
        realtime.subscribe(`${base}.${TABLES.games}.rows.${gameId}`, (ev: RealtimeResponseEvent<GameRow>) => {
          if (ev.payload.$id === gameId) setGame((prev) => newer(prev, ev.payload));
        }),
        realtime.subscribe(
          `${base}.${TABLES.shots}.rows`,
          (ev: RealtimeResponseEvent<ShotRow>) => {
            if (ev.payload.gameId === gameId) setShots((prev) => mergeShot(prev, ev.payload));
          },
          byGame,
        ),
        // Son propre plateau (et celui de l'adversaire une fois révélé). Les permissions de ligne
        // garantissent que l'adversaire ne reçoit jamais d'événement sur notre plateau pendant la partie.
        realtime.subscribe(
          `${base}.${TABLES.boards}.rows`,
          (ev: RealtimeResponseEvent<BoardRow>) => {
            const b = ev.payload;
            if (b.gameId === gameId) setBoards((prev) => ({ ...prev, [b.playerId]: parseShips(b.ships) }));
          },
          byGame,
        ),
      ]);
      if (closed) {
        created.forEach(closeQuietly);
        return;
      }
      subs.push(...created);
      // Des changements ont pu survenir entre le premier chargement et l'abonnement.
      void reload();
    };

    // Léger différé : absorbe le double montage du mode Strict et les navigations rapides, qui sinon
    // ferment un WebSocket encore en cours d'ouverture.
    const timer = setTimeout(() => {
      start().catch((e: unknown) => {
        // Le SDK garde l'abonnement et se reconnecte seul ; on resynchronise quand même par sécurité.
        console.warn('Abonnement temps réel retardé', e);
        if (!closed) setTimeout(() => void reload(), 1500);
      });
    }, 120);

    return () => {
      closed = true;
      clearTimeout(timer);
      subs.forEach(closeQuietly);
    };
  }, [isPlayer, gameId, reload]);

  // ------------------------------------------------------------------ détection de trous
  const maxSeq = shots.length ? shots[shots.length - 1]!.seq : 0;
  const shotCount = game?.shotCount ?? 0;
  useEffect(() => {
    if (shotCount <= maxSeq && maxSeq === shots.length) return;
    // La partie annonce plus de tirs que reçus (ou séquence trouée) : on relit les tirs après un court délai.
    const timer = setTimeout(() => {
      listShots()
        .then(setShots)
        .catch(() => undefined);
    }, 600);
    return () => clearTimeout(timer);
  }, [shotCount, maxSeq, shots.length, listShots]);

  /** Applique immédiatement la réponse de `fire-shot` (qui fait autorité), sans attendre Realtime. */
  const applyShotResponse = useCallback(
    (r: FireShotResponse, shooterId: string) => {
      const row = {
        $id: `${gameId}-s${r.seq}`,
        $sequence: 0,
        $tableId: TABLES.shots,
        $databaseId: DATABASE_ID,
        $createdAt: new Date().toISOString(),
        $updatedAt: new Date().toISOString(),
        $permissions: [],
        gameId,
        shooterId,
        x: r.x,
        y: r.y,
        result: r.result,
        sunkShipType: r.sunkShipType,
        sunkShipCells: r.sunkShipCells ? JSON.stringify(r.sunkShipCells) : null,
        seq: r.seq,
      } as unknown as ShotRow;
      setShots((prev) => mergeShot(prev, row));
    },
    [gameId],
  );

  // Fin de partie : si le plateau adverse n'est pas encore lisible, on demande au serveur de rejouer la révélation.
  const ended = game?.status === 'finished' || game?.status === 'abandoned';
  const boardCount = Object.keys(boards).length;
  const opponentPlaced = game ? game.player1Ready && game.player2Ready : false;
  useEffect(() => {
    if (!ended || !opponentPlaced || boardCount >= 2) return;
    const timer = setTimeout(() => {
      api
        .resyncGame(gameId)
        .then(() => listBoards())
        .then(setBoards)
        .catch(() => undefined);
    }, 1500);
    return () => clearTimeout(timer);
  }, [ended, opponentPlaced, boardCount, gameId, listBoards]);

  return { load, game, shots, boards, reload, applyShotResponse };
}

/** Vue dérivée de la partie pour un joueur donné. */
export function usePlayerView(game: GameRow | null, userId: string | undefined) {
  return useMemo(() => {
    if (!game || !userId) return null;
    const slot: PlayerSlot | null = game.player1Id === userId ? 1 : game.player2Id === userId ? 2 : null;
    if (!slot) return null;
    const me =
      slot === 1
        ? { id: game.player1Id, name: game.player1Name }
        : { id: game.player2Id!, name: game.player2Name ?? '' };
    const opponent =
      slot === 1
        ? game.player2Id
          ? { id: game.player2Id, name: game.player2Name ?? '' }
          : null
        : { id: game.player1Id, name: game.player1Name };
    return {
      slot,
      me,
      opponent,
      myReady: slot === 1 ? game.player1Ready : game.player2Ready,
      opponentReady: slot === 1 ? game.player2Ready : game.player1Ready,
      isMyTurn: game.status === 'playing' && game.currentTurn === userId,
    };
  }, [game, userId]);
}

export type PlayerView = NonNullable<ReturnType<typeof usePlayerView>>;
