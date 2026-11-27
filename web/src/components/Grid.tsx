import { useRef, type DragEvent, type KeyboardEvent } from 'react';
import { COLUMN_LABELS, GRID_SIZE, ROW_LABELS, coordLabel } from '@shared/index.js';
import { t } from '../i18n';
import type { ShipPart } from '../lib/ships';
import { ShipArt } from './ShipArt';

export type CellState = 'water' | 'ship' | 'miss' | 'hit' | 'sunk';

export interface CellView {
  state: CellState;
  preview?: 'ok' | 'bad';
  /** Morceau de navire à dessiner dans la case (navire connu : le sien, ou un navire ennemi coulé/révélé). */
  ship?: ShipPart;
  /** Dernier tir joué sur cette grille. */
  last?: boolean;
  pending?: boolean;
  disabled?: boolean;
  draggable?: boolean;
  /** Texte d'état pour les lecteurs d'écran (sinon déduit de `state`). */
  srState?: string;
}

interface GridProps {
  title: string;
  getCell: (x: number, y: number) => CellView;
  onCellClick?: (x: number, y: number) => void;
  onCellHover?: (cell: { x: number; y: number } | null) => void;
  onCellDragStart?: (x: number, y: number, e: DragEvent<HTMLButtonElement>) => void;
  onCellDragOver?: (x: number, y: number, e: DragEvent<HTMLButtonElement>) => void;
  onCellDrop?: (x: number, y: number, e: DragEvent<HTMLButtonElement>) => void;
  onDragEnd?: () => void;
  /** Désactive toute la grille (ex. pas notre tour). */
  inactive?: boolean;
  className?: string;
}

const SR_STATE: Record<CellState, string> = {
  water: t.cell.water,
  ship: t.cell.ship,
  miss: t.cell.miss,
  hit: t.cell.hit,
  sunk: t.cell.sunk,
};

/** Formes distinctes (en plus des couleurs) : rond = à l'eau, croix = touché, croix pleine sur hachures = coulé. */
function CellIcon({ state }: { state: CellState }) {
  if (state === 'miss') {
    return (
      <svg viewBox="0 0 24 24" className="cell-icon" aria-hidden="true">
        <circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" strokeWidth="2.5" />
      </svg>
    );
  }
  if (state === 'hit' || state === 'sunk') {
    return (
      <svg viewBox="0 0 24 24" className="cell-icon" aria-hidden="true">
        <path
          d="M6 6l12 12M18 6L6 18"
          stroke="currentColor"
          strokeWidth={state === 'sunk' ? 4 : 3}
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return null;
}

export function Grid({
  title,
  getCell,
  onCellClick,
  onCellHover,
  onCellDragStart,
  onCellDragOver,
  onCellDrop,
  onDragEnd,
  inactive,
  className = '',
}: GridProps) {
  const ref = useRef<HTMLDivElement>(null);

  const focusCell = (x: number, y: number) => {
    const el = ref.current?.querySelector<HTMLButtonElement>(`button[data-x="${x}"][data-y="${y}"]`);
    el?.focus();
  };

  const onKeyDown = (x: number, y: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const moves: Record<string, [number, number]> = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    };
    const move = moves[e.key];
    if (move) {
      e.preventDefault();
      const nx = Math.min(GRID_SIZE - 1, Math.max(0, x + move[0]));
      const ny = Math.min(GRID_SIZE - 1, Math.max(0, y + move[1]));
      focusCell(nx, ny);
      onCellHover?.({ x: nx, y: ny });
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      focusCell(e.key === 'Home' ? 0 : GRID_SIZE - 1, y);
    }
  };

  return (
    <div className={`grid-board ${inactive ? 'grid-inactive' : ''} ${className}`}>
      <div ref={ref} role="group" aria-label={title} className="grid-frame" onPointerLeave={() => onCellHover?.(null)}>
        <span aria-hidden="true" />
        {COLUMN_LABELS.map((c) => (
          <span key={c} className="grid-label" aria-hidden="true">
            {c}
          </span>
        ))}
        {ROW_LABELS.map((row, y) => (
          <div key={row} className="contents">
            <span className="grid-label" aria-hidden="true">
              {row}
            </span>
            {COLUMN_LABELS.map((_, x) => {
              const cell = getCell(x, y);
              const stateText = cell.srState ?? SR_STATE[cell.state];
              const previewText = cell.preview === 'bad' ? t.cell.invalid : cell.preview === 'ok' ? t.cell.preview : '';
              const classes = [
                'cell',
                `cell-${cell.state}`,
                cell.ship ? 'cell-has-ship' : '',
                cell.preview ? `cell-preview-${cell.preview}` : '',
                cell.last ? 'cell-last' : '',
                cell.pending ? 'cell-pending' : '',
              ].join(' ');
              return (
                <button
                  key={x}
                  type="button"
                  data-x={x}
                  data-y={y}
                  className={classes}
                  aria-label={t.cell.label(coordLabel(x, y), [stateText, previewText].filter(Boolean).join(', '))}
                  aria-disabled={cell.disabled || inactive || undefined}
                  tabIndex={x === 0 && y === 0 ? 0 : -1}
                  draggable={cell.draggable || undefined}
                  onClick={() => {
                    if (!cell.disabled && !inactive) onCellClick?.(x, y);
                  }}
                  onPointerEnter={() => onCellHover?.({ x, y })}
                  onFocus={() => onCellHover?.({ x, y })}
                  onKeyDown={onKeyDown(x, y)}
                  onDragStart={onCellDragStart ? (e) => onCellDragStart(x, y, e) : undefined}
                  onDragOver={onCellDragOver ? (e) => onCellDragOver(x, y, e) : undefined}
                  onDrop={onCellDrop ? (e) => onCellDrop(x, y, e) : undefined}
                  onDragEnd={onDragEnd}
                >
                  {cell.ship && <ShipArt part={cell.ship} />}
                  <CellIcon state={cell.state} />
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Légende des symboles, pour ne pas dépendre de la couleur. */
export function GridLegend() {
  const items: Array<[CellState, string]> = [
    ['miss', t.result.miss],
    ['hit', t.result.hit],
    ['sunk', t.result.sunk],
    ['ship', t.cell.ship],
  ];
  const swatchShip: ShipPart = { type: 'destroyer', index: 2, orientation: 'H' };
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-sky-100/80" aria-label={t.battle.legend}>
      {items.map(([state, label]) => (
        <li key={state} className="flex items-center gap-2">
          <span
            className={`cell cell-${state} legend-swatch ${state === 'ship' ? 'cell-has-ship' : ''}`}
            aria-hidden="true"
          >
            {state === 'ship' && <ShipArt part={swatchShip} />}
            <CellIcon state={state} />
          </span>
          {label}
        </li>
      ))}
    </ul>
  );
}
