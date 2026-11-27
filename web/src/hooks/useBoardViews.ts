import { useCallback, useMemo } from 'react';
import { cellKey, parseCells, type LastShot, type PlacedShip, type ShipType } from '@shared/index.js';
import type { CellView } from '../components/Grid';
import { partOf, type ShipPart } from '../lib/ships';
import type { GameRow, ShotRow } from './useGame';

export function parseLastShot(json: string | null | undefined): LastShot | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as LastShot;
  } catch {
    return null;
  }
}

/**
 * Calcule l'affichage des deux grilles à partir des tirs (source de vérité) :
 * - grille ennemie : mes tirs ; les cases d'un navire coulé sont révélées ; flotte complète à la fin ;
 * - ma flotte : mes navires et les tirs reçus.
 */
export function useBoardViews(params: {
  game: GameRow;
  shots: ShotRow[];
  myId: string;
  myShips: PlacedShip[];
  opponentShips: PlacedShip[] | null;
}) {
  const { game, shots, myId, myShips, opponentShips } = params;

  const derived = useMemo(() => {
    const mine = new Map<string, ShotRow>();
    const theirs = new Map<string, ShotRow>();
    const sunkEnemyCells = new Set<string>();
    const sunkEnemyTypes: ShipType[] = [];
    /** Morceau de navire ennemi à dessiner : navires coulés, puis toute la flotte si elle est révélée. */
    const enemyPartAt = new Map<string, ShipPart>();
    for (const s of shots) {
      (s.shooterId === myId ? mine : theirs).set(cellKey(s.x, s.y), s);
      if (s.shooterId === myId && s.result === 'sunk') {
        if (s.sunkShipType) sunkEnemyTypes.push(s.sunkShipType);
        const cells = parseCells(s.sunkShipCells).sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
        const orientation = cells.every(([, y]) => y === cells[0]?.[1]) ? 'H' : 'V';
        cells.forEach(([x, y], index) => {
          sunkEnemyCells.add(cellKey(x, y));
          if (s.sunkShipType) enemyPartAt.set(cellKey(x, y), { type: s.sunkShipType, orientation, index });
        });
      }
    }
    for (const ship of opponentShips ?? []) {
      for (const [x, y] of ship.cells) enemyPartAt.set(cellKey(x, y), partOf(ship, x, y));
    }

    const myShipAt = new Map<string, PlacedShip>();
    for (const ship of myShips) for (const [x, y] of ship.cells) myShipAt.set(cellKey(x, y), ship);
    const mySunk = new Set<ShipType>(
      myShips.filter((s) => s.cells.every(([x, y]) => theirs.has(cellKey(x, y)))).map((s) => s.type),
    );

    const enemyShipAt = new Set<string>();
    for (const ship of opponentShips ?? []) for (const [x, y] of ship.cells) enemyShipAt.add(cellKey(x, y));

    return { mine, theirs, sunkEnemyCells, sunkEnemyTypes, enemyPartAt, myShipAt, mySunk, enemyShipAt };
  }, [shots, myId, myShips, opponentShips]);

  const last = parseLastShot(game.lastShot);

  const enemyCell = useCallback(
    (x: number, y: number): CellView => {
      const k = cellKey(x, y);
      const shot = derived.mine.get(k);
      const isLast = !!last && last.by === myId && last.x === x && last.y === y;
      const part = derived.enemyPartAt.get(k);
      const ship = part ? { ship: part } : {};
      if (shot) {
        if (shot.result === 'miss') return { state: 'miss', disabled: true, last: isLast };
        return { state: derived.sunkEnemyCells.has(k) ? 'sunk' : 'hit', disabled: true, last: isLast, ...ship };
      }
      if (derived.sunkEnemyCells.has(k)) return { state: 'sunk', disabled: true, ...ship };
      if (derived.enemyShipAt.has(k)) return { state: 'ship', disabled: true, ...ship };
      return { state: 'water' };
    },
    [derived, last, myId],
  );

  const myCell = useCallback(
    (x: number, y: number): CellView => {
      const k = cellKey(x, y);
      const shot = derived.theirs.get(k);
      const ship = derived.myShipAt.get(k);
      const isLast = !!last && last.by !== myId && last.x === x && last.y === y;
      if (ship && derived.mySunk.has(ship.type))
        return { state: 'sunk', disabled: true, last: isLast, ship: partOf(ship, x, y) };
      if (ship) return { state: shot ? 'hit' : 'ship', disabled: true, last: isLast, ship: partOf(ship, x, y) };
      if (shot) return { state: 'miss', disabled: true, last: isLast };
      return { state: 'water', disabled: true };
    },
    [derived, last, myId],
  );

  return {
    enemyCell,
    myCell,
    sunkEnemyTypes: derived.sunkEnemyTypes,
    mySunkTypes: derived.mySunk,
    myShotKeys: derived.mine,
    last,
  };
}
