import {
  ALLOW_ADJACENT,
  FLEET,
  GRID_SIZE,
  NAME_MAX,
  NAME_MIN,
  SHIP_SIZES,
  SHIP_TYPES,
  type ShipType,
} from './constants.js';
import type { Cell, Orientation, PlacedShip, ShipPlacement, ShotResult } from './types.js';

// ---------------------------------------------------------------------------
// Coordonnées
// ---------------------------------------------------------------------------

export const COLUMN_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.slice(0, GRID_SIZE).split('');
export const ROW_LABELS = Array.from({ length: GRID_SIZE }, (_, i) => String(i + 1));

export function isCoord(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < GRID_SIZE;
}

/** `coordLabel(1, 4)` → `"B5"`. */
export function coordLabel(x: number, y: number): string {
  return `${COLUMN_LABELS[x] ?? '?'}${y + 1}`;
}

export const cellKey = (x: number, y: number): string => `${x},${y}`;

// ---------------------------------------------------------------------------
// Placement
// ---------------------------------------------------------------------------

export function isShipType(t: unknown): t is ShipType {
  return typeof t === 'string' && (SHIP_TYPES as readonly string[]).includes(t);
}

export function isOrientation(o: unknown): o is Orientation {
  return o === 'H' || o === 'V';
}

/** Cases occupées par un navire, sans vérifier qu'elles sont dans la grille. */
export function shipCells(p: Pick<ShipPlacement, 'type' | 'x' | 'y' | 'orientation'>): Cell[] {
  const size = SHIP_SIZES[p.type];
  return Array.from({ length: size }, (_, i) => (p.orientation === 'H' ? [p.x + i, p.y] : [p.x, p.y + i]));
}

export function toPlacedShip(p: ShipPlacement): PlacedShip {
  return { type: p.type, x: p.x, y: p.y, orientation: p.orientation, cells: shipCells(p) };
}

export type PlacementError =
  'MALFORMED' | 'OUT_OF_BOUNDS' | 'OVERLAP' | 'ADJACENT' | 'DUPLICATE_TYPE' | 'MISSING_SHIPS';

export type ShipCheck = { ok: true } | { ok: false; reason: PlacementError };

/**
 * Vérifie qu'un navire peut être ajouté à un ensemble de navires déjà posés
 * (utilisé par l'interface pour l'aperçu et par la validation complète).
 */
export function checkShip(candidate: ShipPlacement, others: readonly ShipPlacement[]): ShipCheck {
  const cells = shipCells(candidate);
  if (!cells.every(([x, y]) => isCoord(x) && isCoord(y))) return { ok: false, reason: 'OUT_OF_BOUNDS' };

  const occupied = new Set<string>();
  for (const o of others) for (const [x, y] of shipCells(o)) occupied.add(cellKey(x, y));

  if (cells.some(([x, y]) => occupied.has(cellKey(x, y)))) return { ok: false, reason: 'OVERLAP' };

  if (!ALLOW_ADJACENT) {
    for (const [x, y] of cells) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (occupied.has(cellKey(x + dx, y + dy))) return { ok: false, reason: 'ADJACENT' };
        }
      }
    }
  }
  return { ok: true };
}

export type FleetValidation =
  { ok: true; ships: PlacedShip[] } | { ok: false; reason: PlacementError; type?: ShipType };

/**
 * Validation qui fait autorité : accepte une entrée non fiable (corps de requête),
 * vérifie la forme, la composition exacte de la flotte, les limites et les chevauchements.
 * Les cases sont toujours recalculées : on ne fait jamais confiance aux `cells` envoyées.
 */
export function validateFleet(input: unknown): FleetValidation {
  if (!Array.isArray(input) || input.length > FLEET.length * 2) return { ok: false, reason: 'MALFORMED' };

  const placements: ShipPlacement[] = [];
  for (const raw of input) {
    if (typeof raw !== 'object' || raw === null) return { ok: false, reason: 'MALFORMED' };
    const { type, x, y, orientation } = raw as Record<string, unknown>;
    if (!isShipType(type) || !isOrientation(orientation)) return { ok: false, reason: 'MALFORMED' };
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isInteger(x) || !Number.isInteger(y)) {
      return { ok: false, reason: 'MALFORMED' };
    }
    placements.push({ type, x, y, orientation });
  }

  const seen = new Set<ShipType>();
  for (const p of placements) {
    if (seen.has(p.type)) return { ok: false, reason: 'DUPLICATE_TYPE', type: p.type };
    seen.add(p.type);
  }
  for (const { type } of FLEET) {
    if (!seen.has(type)) return { ok: false, reason: 'MISSING_SHIPS', type };
  }

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i]!;
    const check = checkShip(p, placements.slice(0, i));
    if (!check.ok) return { ok: false, reason: check.reason, type: p.type };
  }

  // Ordre canonique (celui de FLEET) pour un stockage stable.
  const order = (t: ShipType) => SHIP_TYPES.indexOf(t);
  return {
    ok: true,
    ships: placements.sort((a, b) => order(a.type) - order(b.type)).map(toPlacedShip),
  };
}

/** Placement aléatoire toujours valide (essais successifs, puis recommence si bloqué). */
export function randomFleet(rng: () => number = Math.random): PlacedShip[] {
  for (let attempt = 0; attempt < 100; attempt++) {
    const placed: ShipPlacement[] = [];
    let failed = false;
    for (const { type, size } of FLEET) {
      let ok = false;
      for (let tries = 0; tries < 200 && !ok; tries++) {
        const orientation: Orientation = rng() < 0.5 ? 'H' : 'V';
        const maxX = orientation === 'H' ? GRID_SIZE - size : GRID_SIZE - 1;
        const maxY = orientation === 'V' ? GRID_SIZE - size : GRID_SIZE - 1;
        const candidate: ShipPlacement = {
          type,
          orientation,
          x: Math.floor(rng() * (maxX + 1)),
          y: Math.floor(rng() * (maxY + 1)),
        };
        if (checkShip(candidate, placed).ok) {
          placed.push(candidate);
          ok = true;
        }
      }
      if (!ok) {
        failed = true;
        break;
      }
    }
    if (!failed) return placed.map(toPlacedShip);
  }
  throw new Error('randomFleet: impossible de placer la flotte');
}

// ---------------------------------------------------------------------------
// Tirs
// ---------------------------------------------------------------------------

export interface ShotOutcome {
  result: ShotResult;
  /** Le navire touché ou coulé. */
  ship: PlacedShip | null;
  /** Tous les navires de la flotte sont coulés après ce tir. */
  fleetSunk: boolean;
}

/**
 * Résultat d'un tir en (x, y) sur une flotte, compte tenu des tirs précédents sur ce même plateau.
 * Ne vérifie pas les doublons (c'est le rôle de l'appelant).
 */
export function resolveShot(
  ships: readonly PlacedShip[],
  previousShots: ReadonlyArray<{ x: number; y: number }>,
  x: number,
  y: number,
): ShotOutcome {
  const hits = new Set(previousShots.map((s) => cellKey(s.x, s.y)));
  hits.add(cellKey(x, y));

  const ship = ships.find((s) => s.cells.some(([cx, cy]) => cx === x && cy === y)) ?? null;
  if (!ship) return { result: 'miss', ship: null, fleetSunk: isFleetSunk(ships, hits) };

  const sunk = ship.cells.every(([cx, cy]) => hits.has(cellKey(cx, cy)));
  return { result: sunk ? 'sunk' : 'hit', ship, fleetSunk: isFleetSunk(ships, hits) };
}

export function isFleetSunk(ships: readonly PlacedShip[], hits: ReadonlySet<string>): boolean {
  return ships.length > 0 && ships.every((s) => s.cells.every(([x, y]) => hits.has(cellKey(x, y))));
}

// ---------------------------------------------------------------------------
// Sérialisation / désérialisation tolérante
// ---------------------------------------------------------------------------

/** Relit un plateau stocké en JSON. Renvoie `[]` si le contenu est illisible. */
export function parseShips(json: string | null | undefined): PlacedShip[] {
  if (!json) return [];
  try {
    const v = validateFleet(JSON.parse(json));
    return v.ok ? v.ships : [];
  } catch {
    return [];
  }
}

export function parseCells(json: string | null | undefined): Cell[] {
  if (!json) return [];
  try {
    const v: unknown = JSON.parse(json);
    if (!Array.isArray(v)) return [];
    return v.filter((c): c is Cell => Array.isArray(c) && c.length === 2 && isCoord(c[0]) && isCoord(c[1]));
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Pseudos
// ---------------------------------------------------------------------------

/**
 * Nettoie un pseudo : supprime les caractères de contrôle, les caractères invisibles,
 * les chevrons et caractères à risque, compresse les espaces, tronque à NAME_MAX.
 * Renvoie `null` si le résultat est trop court.
 */
/** Contrôles C0/C1, caractères invisibles (zero-width, bidi), séparateurs de ligne, BOM. */
const INVISIBLE_RANGES: Array<[number, number]> = [
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x206f],
  [0xfeff, 0xfeff],
];
const hex4 = (n: number) => '\\u' + n.toString(16).padStart(4, '0');
const INVISIBLE_RE = new RegExp(
  '[' + INVISIBLE_RANGES.map(([a, b]) => (a === b ? hex4(a) : `${hex4(a)}-${hex4(b)}`)).join('') + ']',
  'g',
);

export function sanitizeName(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const cleaned = input
    .normalize('NFC')
    .replace(INVISIBLE_RE, '')
    // caractères à risque en HTML, gabarits ou formules
    .replace(/[<>"'`\\{}=]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = Array.from(cleaned).slice(0, NAME_MAX).join('').trim();
  return Array.from(chars).length >= NAME_MIN ? chars : null;
}
