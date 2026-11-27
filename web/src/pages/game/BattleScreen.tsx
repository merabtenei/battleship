import { useEffect, useRef, useState } from 'react';
import type { PlacedShip } from '@shared/index.js';
import { t } from '../../i18n';
import { Grid, GridLegend, type CellView } from '../../components/Grid';
import { useBoardViews } from '../../hooks/useBoardViews';
import type { GameRow, PlayerView, ShotRow } from '../../hooks/useGame';
import type { FireShotResponse } from '@shared/index.js';
import { api, errorMessage } from '../../lib/api';
import { play } from '../../lib/sound';
import { EnemyFleetStatus, ShotFeedback, ShotLog } from './BattleParts';

export function TurnBanner({ view }: { view: PlayerView }) {
  return (
    <div
      role="status"
      aria-live="assertive"
      className={`turn-banner truncate rounded-2xl px-4 py-2.5 text-center font-display text-xl font-extrabold shadow-lg shadow-black/40 sm:px-5 sm:py-4 sm:text-3xl ${
        view.isMyTurn ? 'turn-mine bg-emerald-500 text-abyss' : 'bg-slate-700 text-foam/90'
      }`}
    >
      <span aria-hidden="true">{view.isMyTurn ? '🎯 ' : '⏳ '}</span>
      {view.isMyTurn ? t.battle.yourTurn : t.battle.theirTurn(view.opponent?.name ?? t.common.opponent)}
    </div>
  );
}

type BattleView = 'enemy' | 'mine';

/** Délai avant de basculer de grille, pour laisser voir le résultat du dernier tir. */
const SWITCH_DELAY_MS = 1200;

/**
 * Sur téléphone, une seule grille à la fois, en pleine largeur : la grille utile est choisie automatiquement
 * (ma flotte pendant le tour adverse, la grille ennemie pendant le mien). Un onglet permet de changer à la main
 * jusqu'au prochain changement de tour.
 */
function useBattleView(isMyTurn: boolean) {
  const [auto, setAuto] = useState<BattleView>(isMyTurn ? 'enemy' : 'mine');
  const [manual, setManual] = useState<BattleView | null>(null);
  useEffect(() => {
    const target: BattleView = isMyTurn ? 'enemy' : 'mine';
    const timer = setTimeout(() => {
      setAuto(target);
      setManual(null);
    }, SWITCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isMyTurn]);
  return [manual ?? auto, setManual] as const;
}

function ViewTabs({ active, onChange }: { active: BattleView; onChange: (v: BattleView) => void }) {
  const tab = (value: BattleView, label: string, icon: string) => (
    <button
      type="button"
      aria-pressed={active === value}
      onClick={() => onChange(value)}
      className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition ${
        active === value ? 'bg-sea text-white shadow' : 'text-foam/70'
      }`}
    >
      <span aria-hidden="true">{icon}</span>
      {label}
    </button>
  );
  return (
    <div role="group" aria-label={t.battle.views} className="flex gap-1 rounded-xl bg-abyss/70 p-1 lg:hidden">
      {tab('enemy', t.battle.tabEnemy, '🎯')}
      {tab('mine', t.battle.tabMine, '🚢')}
    </div>
  );
}

export function BattleScreen({
  game,
  view,
  shots,
  myShips,
  onShot,
}: {
  game: GameRow;
  view: PlayerView;
  shots: ShotRow[];
  myShips: PlacedShip[];
  onShot: (r: FireShotResponse) => void;
}) {
  const boards = useBoardViews({ game, shots, myId: view.me.id, myShips, opponentShips: null });
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeView, setManualView] = useBattleView(view.isMyTurn);

  // Petit signal sonore quand c'est à nous de jouer.
  const wasMyTurn = useRef(view.isMyTurn);
  useEffect(() => {
    if (view.isMyTurn && !wasMyTurn.current) play('turn');
    wasMyTurn.current = view.isMyTurn;
  }, [view.isMyTurn]);

  const fire = async (x: number, y: number) => {
    if (pending || !view.isMyTurn || boards.myShotKeys.has(`${x},${y}`)) return;
    setPending({ x, y });
    setError(null);
    try {
      onShot(await api.fireShot(game.$id, x, y));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(null);
    }
  };

  const enemyCell = (x: number, y: number): CellView => {
    const cell = boards.enemyCell(x, y);
    if (pending?.x === x && pending.y === y) return { ...cell, pending: true, disabled: true };
    if (!view.isMyTurn || pending) return { ...cell, disabled: true };
    return cell;
  };

  const shown = (v: BattleView) => (activeView === v ? 'flex' : 'hidden lg:flex');

  return (
    <div className="flex flex-col gap-3 sm:gap-5">
      <ShotFeedback lastShotJson={game.lastShot} myId={view.me.id} />
      {/* Bandeau de tour toujours visible sur téléphone, même en faisant défiler. */}
      <div className="battle-bar sticky top-1 z-20 -mx-1 flex flex-col gap-1.5 rounded-2xl bg-abyss/85 p-1 backdrop-blur lg:static lg:mx-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        <TurnBanner view={view} />
        <ViewTabs active={activeView} onChange={setManualView} />
      </div>
      <p role="alert" className="-my-1 min-h-5 text-center text-sm text-red-300 sm:my-0">
        {pending ? t.battle.firing : error}
      </p>

      <div className="grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="enemy-title"
          className={`panel ${shown('enemy')} flex-col items-center gap-2 p-2 sm:gap-3 sm:p-6`}
        >
          <h2 id="enemy-title" className="self-start px-1 font-display text-base font-bold sm:px-0 sm:text-lg">
            {t.battle.enemyGrid} — {view.opponent?.name}
          </h2>
          <Grid title={t.battle.enemyGrid} getCell={enemyCell} onCellClick={fire} inactive={!view.isMyTurn} />
          <div className="w-full">
            <EnemyFleetStatus sunk={boards.sunkEnemyTypes} />
          </div>
        </section>

        <section
          aria-labelledby="mine-title"
          className={`panel ${shown('mine')} flex-col items-center gap-2 p-2 sm:gap-3 sm:p-6`}
        >
          <h2 id="mine-title" className="self-start px-1 font-display text-base font-bold sm:px-0 sm:text-lg">
            {t.battle.myFleet} — {view.me.name}
          </h2>
          <Grid title={t.battle.myFleet} getCell={boards.myCell} inactive />
          <div className="w-full">
            <ShotLog shots={shots} view={view} />
          </div>
        </section>
      </div>
      <p className="landscape-hint text-center text-xs text-foam/60">{t.battle.portraitHint}</p>
      <GridLegend />
    </div>
  );
}
