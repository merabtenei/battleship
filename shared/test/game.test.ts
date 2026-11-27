import { describe, expect, it } from 'vitest';
import {
  ALLOW_ADJACENT,
  FLEET,
  FLEET_CELLS,
  GRID_SIZE,
  checkShip,
  coordLabel,
  parseShips,
  randomFleet,
  resolveShot,
  sanitizeName,
  shipCells,
  validateFleet,
  type PlacedShip,
  type ShipPlacement,
} from '../src/index.js';

/** Flotte valide de référence : un navire par ligne, collés à gauche. */
const VALID: ShipPlacement[] = [
  { type: 'carrier', x: 0, y: 0, orientation: 'H' },
  { type: 'cruiser', x: 0, y: 2, orientation: 'H' },
  { type: 'destroyer', x: 0, y: 4, orientation: 'H' },
  { type: 'submarine', x: 0, y: 6, orientation: 'H' },
  { type: 'torpedo', x: 0, y: 8, orientation: 'H' },
];

const replace = (type: ShipPlacement['type'], patch: Partial<ShipPlacement>) =>
  VALID.map((s) => (s.type === type ? { ...s, ...patch } : s));

function placed(): PlacedShip[] {
  const v = validateFleet(VALID);
  if (!v.ok) throw new Error('flotte de référence invalide');
  return v.ships;
}

describe('coordonnées', () => {
  it('affiche A–J et 1–10', () => {
    expect(coordLabel(0, 0)).toBe('A1');
    expect(coordLabel(9, 9)).toBe('J10');
    expect(coordLabel(1, 4)).toBe('B5');
  });
});

describe('shipCells', () => {
  it('calcule les cases horizontales et verticales', () => {
    expect(shipCells({ type: 'torpedo', x: 3, y: 4, orientation: 'H' })).toEqual([
      [3, 4],
      [4, 4],
    ]);
    expect(shipCells({ type: 'destroyer', x: 3, y: 4, orientation: 'V' })).toEqual([
      [3, 4],
      [3, 5],
      [3, 6],
    ]);
  });
});

describe('validateFleet', () => {
  it('accepte une flotte complète et valide, et recalcule les cases', () => {
    const v = validateFleet(VALID);
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.ships).toHaveLength(FLEET.length);
      expect(v.ships.flatMap((s) => s.cells)).toHaveLength(FLEET_CELLS);
    }
  });

  it('ignore les cases envoyées par le client', () => {
    const forged = VALID.map((s) => ({ ...s, cells: [[9, 9]] }));
    const v = validateFleet(forged);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.ships[0]!.cells[0]).toEqual([0, 0]);
  });

  it('accepte les navires verticaux en bord de grille', () => {
    const v = validateFleet(replace('carrier', { x: 9, y: 5, orientation: 'V' }));
    expect(v.ok).toBe(true);
  });

  it('refuse une sortie de grille (horizontale, verticale, négative)', () => {
    expect(validateFleet(replace('carrier', { x: 6 }))).toMatchObject({ ok: false, reason: 'OUT_OF_BOUNDS' });
    expect(validateFleet(replace('torpedo', { y: 9, orientation: 'V' }))).toMatchObject({
      ok: false,
      reason: 'OUT_OF_BOUNDS',
    });
    expect(validateFleet(replace('torpedo', { x: -1 }))).toMatchObject({ ok: false, reason: 'OUT_OF_BOUNDS' });
    expect(validateFleet(replace('torpedo', { x: GRID_SIZE }))).toMatchObject({ ok: false });
  });

  it('refuse un chevauchement', () => {
    const v = validateFleet(replace('torpedo', { x: 4, y: 0, orientation: 'V' }));
    expect(v).toMatchObject({ ok: false, reason: 'OVERLAP' });
  });

  it('respecte ALLOW_ADJACENT pour des navires qui se touchent', () => {
    const v = validateFleet(replace('cruiser', { y: 1 }));
    expect(v.ok).toBe(ALLOW_ADJACENT);
  });

  it('refuse une flotte incomplète, un doublon ou un type inconnu', () => {
    expect(validateFleet(VALID.slice(0, 4))).toMatchObject({ ok: false, reason: 'MISSING_SHIPS' });
    expect(validateFleet([...VALID.slice(0, 4), { ...VALID[3]!, y: 9 }])).toMatchObject({
      ok: false,
      reason: 'DUPLICATE_TYPE',
    });
    expect(validateFleet([...VALID, { type: 'yacht', x: 5, y: 9, orientation: 'H' }])).toMatchObject({
      ok: false,
      reason: 'MALFORMED',
    });
  });

  it('refuse les entrées mal formées', () => {
    for (const bad of [
      null,
      'ships',
      42,
      {},
      [null],
      [{ ...VALID[0], x: 1.5 }],
      [{ ...VALID[0], x: '1' }],
      [{ ...VALID[0], orientation: 'D' }],
    ]) {
      expect(validateFleet(bad).ok).toBe(false);
    }
  });
});

describe('checkShip (aperçu de l’interface)', () => {
  it('signale un chevauchement avant l’envoi', () => {
    const others = VALID.filter((s) => s.type !== 'torpedo');
    expect(checkShip({ type: 'torpedo', x: 1, y: 0, orientation: 'V' }, others)).toEqual({
      ok: false,
      reason: 'OVERLAP',
    });
    expect(checkShip({ type: 'torpedo', x: 8, y: 9, orientation: 'H' }, others)).toEqual({ ok: true });
  });
});

describe('resolveShot', () => {
  const ships = placed();

  it('à l’eau', () => {
    expect(resolveShot(ships, [], 9, 9)).toMatchObject({ result: 'miss', ship: null, fleetSunk: false });
  });

  it('touché puis coulé', () => {
    expect(resolveShot(ships, [], 0, 8)).toMatchObject({ result: 'hit', fleetSunk: false });
    const r = resolveShot(ships, [{ x: 0, y: 8 }], 1, 8);
    expect(r.result).toBe('sunk');
    expect(r.ship?.type).toBe('torpedo');
    expect(r.fleetSunk).toBe(false);
  });

  it('les tirs à l’eau précédents ne comptent pas pour couler', () => {
    expect(resolveShot(ships, [{ x: 2, y: 8 }], 1, 8).result).toBe('hit');
  });

  it('détecte la victoire au dernier tir', () => {
    const all = ships.flatMap((s) => s.cells).map(([x, y]) => ({ x, y }));
    const last = all.pop()!;
    const r = resolveShot(ships, all, last.x, last.y);
    expect(r.result).toBe('sunk');
    expect(r.fleetSunk).toBe(true);
  });
});

describe('randomFleet', () => {
  it('produit toujours une flotte valide (1000 itérations)', () => {
    for (let i = 0; i < 1000; i++) {
      const fleet = randomFleet();
      const v = validateFleet(fleet);
      expect(v.ok).toBe(true);
    }
  });

  it('est déterministe avec un générateur fourni', () => {
    let seed = 42;
    const rng = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    const a = randomFleet(rng);
    seed = 42;
    expect(randomFleet(rng)).toEqual(a);
  });
});

describe('parseShips', () => {
  it('relit un plateau stocké et ignore le contenu corrompu', () => {
    expect(parseShips(JSON.stringify(placed()))).toHaveLength(FLEET.length);
    expect(parseShips('{oops')).toEqual([]);
    expect(parseShips(null)).toEqual([]);
  });
});

describe('sanitizeName', () => {
  it('trim et compresse les espaces', () => {
    expect(sanitizeName('   Jean   Bart  ')).toBe('Jean Bart');
  });
  it('filtre les caractères dangereux et invisibles', () => {
    expect(sanitizeName('<b>Bob</b>')).toBe('bBob/b');
    expect(sanitizeName('x" onmouseover="y')).toBe('x onmouseovery');
    expect(sanitizeName('Al​i\u0000ce')).toBe('Alice');
  });
  it('limite à 20 caractères', () => {
    expect(sanitizeName('a'.repeat(50))).toHaveLength(20);
    expect(sanitizeName('🚢'.repeat(30))).toBe('🚢'.repeat(20));
  });
  it('refuse les pseudos trop courts ou non textuels', () => {
    expect(sanitizeName('a')).toBeNull();
    expect(sanitizeName('  <> ')).toBeNull();
    expect(sanitizeName(12)).toBeNull();
  });
});
