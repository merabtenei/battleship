import type { Orientation, ShipType } from '@shared/index.js';

/** Morceau de navire affiché dans une case : `index` = position dans le navire (0 = poupe / haut). */
export interface ShipPart {
  type: ShipType;
  index: number;
  orientation: Orientation;
}

/** Morceau de navire en position `index` pour une case donnée d'un navire placé. */
export function partOf(
  ship: { type: ShipType; x: number; y: number; orientation: Orientation },
  x: number,
  y: number,
): ShipPart {
  return { type: ship.type, orientation: ship.orientation, index: ship.orientation === 'H' ? x - ship.x : y - ship.y };
}
