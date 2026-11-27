import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FLEET,
  cellKey,
  checkShip,
  isCoord,
  randomFleet,
  shipCells,
  type Orientation,
  type ShipPlacement,
  type ShipType,
} from '@shared/index.js';
import { t } from '../i18n';

const firstUnplaced = (ships: ShipPlacement[]): ShipType | null =>
  FLEET.find((f) => !ships.some((s) => s.type === f.type))?.type ?? null;

/**
 * État local du placement. La validation instantanée utilise exactement les règles de shared/
 * que la function place-ships applique côté serveur.
 */
export function usePlacement() {
  const [ships, setShips] = useState<ShipPlacement[]>([]);
  const [selected, setSelected] = useState<ShipType | null>('carrier');
  const [orientation, setOrientation] = useState<Orientation>('H');
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  /** Case du navire saisie lors d'un déplacement (pour garder le navire « sous le doigt »). */
  const [grabOffset, setGrabOffset] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  const rotate = useCallback(() => setOrientation((o) => (o === 'H' ? 'V' : 'H')), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        rotate();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rotate]);

  const candidateAt = useCallback(
    (x: number, y: number): ShipPlacement | null => {
      if (!selected) return null;
      return orientation === 'H'
        ? { type: selected, orientation, x: x - grabOffset, y }
        : { type: selected, orientation, x, y: y - grabOffset };
    },
    [selected, orientation, grabOffset],
  );

  const candidate = hover ? candidateAt(hover.x, hover.y) : null;
  const check = candidate ? checkShip(candidate, ships) : null;

  const preview = useMemo(() => {
    const map = new Map<string, 'ok' | 'bad'>();
    if (!candidate || !check) return map;
    for (const [x, y] of shipCells(candidate)) {
      if (isCoord(x) && isCoord(y)) map.set(cellKey(x, y), check.ok ? 'ok' : 'bad');
    }
    return map;
  }, [candidate, check]);

  const occupancy = useMemo(() => {
    const map = new Map<string, ShipPlacement>();
    for (const s of ships) for (const [x, y] of shipCells(s)) map.set(cellKey(x, y), s);
    return map;
  }, [ships]);

  /** Reprend un navire posé (pour le déplacer ou le pivoter). */
  const pickUp = useCallback((ship: ShipPlacement, offset = 0) => {
    setShips((prev) => prev.filter((s) => s.type !== ship.type));
    setSelected(ship.type);
    setOrientation(ship.orientation);
    setGrabOffset(offset);
    setMessage(null);
  }, []);

  const selectShip = useCallback(
    (type: ShipType) => {
      const placed = ships.find((s) => s.type === type);
      if (placed) pickUp(placed, 0);
      else {
        setSelected(type);
        setGrabOffset(0);
        setMessage(null);
      }
    },
    [ships, pickUp],
  );

  /** Clic / tap / dépôt sur une case. */
  const actAt = useCallback(
    (x: number, y: number) => {
      if (!selected) {
        const ship = occupancy.get(cellKey(x, y));
        if (ship) {
          const offset = ship.orientation === 'H' ? x - ship.x : y - ship.y;
          pickUp(ship, offset);
          setHover({ x, y });
        }
        return;
      }
      const c = candidateAt(x, y);
      if (!c) return;
      const result = checkShip(c, ships);
      if (!result.ok) {
        setHover({ x, y });
        setMessage(t.placement.invalid[result.reason] ?? t.errors.INVALID_PLACEMENT);
        return;
      }
      const next = [...ships, c];
      setShips(next);
      setSelected(firstUnplaced(next));
      setGrabOffset(0);
      setMessage(null);
      // Sans survol au tactile : on efface l'aperçu, sinon le navire suivant s'afficherait sur celui qu'on vient de poser.
      setHover(null);
    },
    [selected, occupancy, candidateAt, ships, pickUp],
  );

  const randomize = useCallback(() => {
    setShips(randomFleet().map(({ type, x, y, orientation: o }) => ({ type, x, y, orientation: o })));
    setSelected(null);
    setGrabOffset(0);
    setMessage(null);
  }, []);

  const reset = useCallback(() => {
    setShips([]);
    setSelected('carrier');
    setOrientation('H');
    setGrabOffset(0);
    setMessage(null);
  }, []);

  return {
    ships,
    selected,
    orientation,
    hover,
    setHover,
    candidate,
    preview,
    occupancy,
    message,
    complete: ships.length === FLEET.length,
    remaining: FLEET.length - ships.length,
    rotate,
    selectShip,
    pickUp,
    actAt,
    randomize,
    reset,
  };
}
