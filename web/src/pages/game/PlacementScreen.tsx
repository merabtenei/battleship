import { useState, type DragEvent } from 'react';
import { FLEET, SHIP_SIZES, cellKey, toPlacedShip, type PlacedShip, type ShipType } from '@shared/index.js';
import { t } from '../../i18n';
import { Grid, type CellView } from '../../components/Grid';
import { ShipSilhouette } from '../../components/ShipArt';
import { partOf } from '../../lib/ships';
import { usePlacement } from '../../hooks/usePlacement';
import { api, errorMessage } from '../../lib/api';
import { useIsTouch } from '../../lib/media';

function ShipPalette({ placement }: { placement: ReturnType<typeof usePlacement> }) {
  const onDragStart = (type: ShipType) => (e: DragEvent<HTMLButtonElement>) => {
    placement.selectShip(type);
    e.dataTransfer.setData('text/plain', type);
    e.dataTransfer.effectAllowed = 'move';
  };
  return (
    // Téléphone : puces compactes sur 2 colonnes, juste au-dessus de la grille. Ordinateur : liste verticale.
    <ul className="grid grid-cols-2 gap-1.5 lg:flex lg:flex-col lg:gap-2" aria-label={t.placement.title}>
      {FLEET.map(({ type, size }) => {
        const placed = placement.ships.some((s) => s.type === type);
        const active = placement.selected === type;
        return (
          <li key={type} className={type === 'carrier' ? 'col-span-2 lg:col-span-1' : ''}>
            <button
              type="button"
              draggable
              onDragStart={onDragStart(type)}
              onClick={() => placement.selectShip(type)}
              aria-pressed={active}
              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-sm transition lg:px-3 lg:py-2 lg:text-base ${
                active
                  ? 'border-brass bg-brass/15 text-white'
                  : placed
                    ? 'border-emerald-400/40 bg-emerald-900/20 text-foam/80'
                    : 'border-sky-300/20 bg-abyss/40 text-foam hover:border-sky-300/50'
              }`}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span aria-hidden="true">{placed ? '✓' : active ? '▸' : '·'}</span>
                <span className="truncate">{t.ships[type]}</span>
              </span>
              <span className="flex shrink-0 items-center" aria-label={`${size} cases`}>
                <ShipSilhouette type={type} className="h-3 w-auto lg:h-4" />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Placement de la flotte. Une fois « Prêt », la flotte est envoyée et n'est plus modifiable. */
export function PlacementScreen({ gameId, onPlaced }: { gameId: string; onPlaced: () => void }) {
  const placement = usePlacement();
  const isTouch = useIsTouch();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getCell = (x: number, y: number): CellView => {
    const k = cellKey(x, y);
    const preview = placement.preview.get(k);
    const ship = placement.occupancy.get(k);
    // L'aperçu montre le navire en cours de placement, par-dessus ce qui est déjà posé.
    const drawn = preview && placement.candidate ? placement.candidate : ship;
    return {
      state: ship ? 'ship' : 'water',
      ...(preview ? { preview } : {}),
      ...(drawn ? { ship: partOf(drawn, x, y) } : {}),
      draggable: !!ship,
    };
  };

  const onCellDragStart = (x: number, y: number, e: DragEvent<HTMLButtonElement>) => {
    const ship = placement.occupancy.get(cellKey(x, y));
    if (!ship) return e.preventDefault();
    const offset = ship.orientation === 'H' ? x - ship.x : y - ship.y;
    placement.pickUp(ship, offset);
    e.dataTransfer.setData('text/plain', ship.type);
    e.dataTransfer.effectAllowed = 'move';
  };

  const ready = async () => {
    setSending(true);
    setError(null);
    try {
      await api.placeShips(gameId, placement.ships);
      // L'écran change quand la partie indique que nous sommes prêts (temps réel, ou relecture immédiate).
      onPlaced();
    } catch (e) {
      setError(errorMessage(e));
      setSending(false);
    }
  };

  const selectedLabel = placement.selected ? t.placement.selected(t.ships[placement.selected]) : t.placement.pickShip;
  const readyButton = (
    <button
      type="button"
      className="btn-primary w-full text-lg"
      disabled={!placement.complete || sending}
      onClick={ready}
    >
      {sending ? t.placement.sending : t.placement.ready}
    </button>
  );

  return (
    <section className="panel">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className="font-display text-xl font-bold sm:text-2xl">{t.placement.title}</h2>
        <p className="text-sm text-foam/70">{t.placement.remaining(placement.remaining)}</p>
      </div>
      <p className="mt-1 text-xs text-foam/70 sm:text-sm">{isTouch ? t.placement.helpTouch : t.placement.help}</p>

      {/*
        Téléphone : navires → grille → outils, dans cet ordre, sans aller-retour.
        Ordinateur : grille à gauche, navires et outils à droite.
      */}
      <div className="mt-3 grid gap-3 sm:mt-5 lg:grid-cols-[minmax(0,30rem)_1fr] lg:gap-x-6 lg:gap-y-4">
        <div className="flex flex-col gap-2 lg:col-start-2 lg:row-start-1">
          <p className="text-sm font-semibold text-brass" aria-live="polite">
            {selectedLabel}
            {placement.selected && (
              <span className="ml-1 font-normal text-foam/70">
                ({placement.orientation === 'H' ? t.placement.horizontal : t.placement.vertical},{' '}
                {SHIP_SIZES[placement.selected]} cases)
              </span>
            )}
          </p>
          <ShipPalette placement={placement} />
          {placement.ships.length > 0 && <p className="text-xs text-foam/60">{t.placement.placedHint}</p>}
        </div>

        <Grid
          title={t.battle.myFleet}
          getCell={getCell}
          onCellClick={placement.actAt}
          onCellHover={placement.setHover}
          onCellDragStart={onCellDragStart}
          onCellDragOver={(x, y, e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (placement.hover?.x !== x || placement.hover?.y !== y) placement.setHover({ x, y });
          }}
          onCellDrop={(x, y, e) => {
            e.preventDefault();
            placement.actAt(x, y);
          }}
          className="mx-auto lg:col-start-1 lg:row-span-2 lg:row-start-1"
        />

        <div className="flex flex-col gap-2 lg:col-start-2 lg:row-start-2 lg:gap-4">
          <div className="grid grid-cols-3 gap-2 lg:flex lg:flex-wrap">
            <button
              type="button"
              className="btn-secondary px-2 text-sm lg:px-4 lg:text-base"
              onClick={placement.rotate}
            >
              <span aria-hidden="true">{placement.orientation === 'H' ? '↔' : '↕'}</span>
              <span className="lg:hidden">{t.placement.rotateShort}</span>
              <span className="hidden lg:inline">{t.placement.rotate}</span>
            </button>
            <button
              type="button"
              className="btn-secondary px-2 text-sm lg:px-4 lg:text-base"
              onClick={placement.randomize}
            >
              <span aria-hidden="true">🎲</span>
              <span className="lg:hidden">{t.placement.randomShort}</span>
              <span className="hidden lg:inline">{t.placement.random}</span>
            </button>
            <button type="button" className="btn-ghost px-2 text-sm lg:px-4 lg:text-base" onClick={placement.reset}>
              <span className="lg:hidden">{t.placement.resetShort}</span>
              <span className="hidden lg:inline">{t.placement.reset}</span>
            </button>
          </div>
          <p role="alert" className="min-h-5 text-sm text-red-300">
            {placement.message ?? error}
          </p>
          <div className="hidden lg:block">{readyButton}</div>
        </div>
      </div>
      {/*
        Sur téléphone, « Prêt » reste collé en bas de l'écran, toujours accessible au pouce.
        Il doit être un enfant direct du panneau : un élément sticky ne sort jamais de son parent.
      */}
      <div className="safe-bottom sticky bottom-0 z-10 -mx-3 mt-1 bg-navy/95 px-3 pt-2 backdrop-blur sm:-mx-6 sm:px-6 lg:hidden">
        {readyButton}
      </div>
    </section>
  );
}

/** Affichage en lecture seule de sa flotte validée, pendant l'attente de l'adversaire. */
export function FleetPreview({ ships }: { ships: PlacedShip[] }) {
  const at = new Map(ships.flatMap((s) => toPlacedShip(s).cells.map(([x, y]) => [cellKey(x, y), s] as const)));
  return (
    <Grid
      title={t.battle.myFleet}
      getCell={(x, y) => {
        const ship = at.get(cellKey(x, y));
        return ship ? { state: 'ship', ship: partOf(ship, x, y), disabled: true } : { state: 'water', disabled: true };
      }}
      inactive
      className="mx-auto"
    />
  );
}
