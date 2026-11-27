import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { PlacedShip } from '@shared/index.js';
import { t } from '../../i18n';
import { Grid, GridLegend } from '../../components/Grid';
import { useBoardViews } from '../../hooks/useBoardViews';
import type { GameRow, PlayerView, ShotRow } from '../../hooks/useGame';
import { api, errorMessage } from '../../lib/api';
import { play } from '../../lib/sound';
import { ShotLog } from './BattleParts';

/** Fin de partie : victoire/défaite, révélation de la flotte adverse, revanche. */
export function EndScreen({
  game,
  view,
  shots,
  myShips,
  opponentShips,
}: {
  game: GameRow;
  view: PlayerView;
  shots: ShotRow[];
  myShips: PlacedShip[];
  opponentShips: PlacedShip[] | null;
}) {
  const navigate = useNavigate();
  const boards = useBoardViews({ game, shots, myId: view.me.id, myShips, opponentShips });
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const won = game.winnerId === view.me.id;
  const abandoned = game.status === 'abandoned';

  const played = useRef(false);
  useEffect(() => {
    if (played.current) return;
    played.current = true;
    if (game.winnerId) play(won ? 'win' : 'lose');
  }, [won, game.winnerId]);

  const subtitle = abandoned
    ? game.winnerId === null
      ? t.end.cancelled
      : won
        ? t.end.opponentForfeited(view.opponent?.name ?? t.common.opponent)
        : t.end.youForfeited
    : won
      ? t.end.victoryText
      : t.end.defeatText;

  const rematch = async () => {
    setRequesting(true);
    setError(null);
    try {
      const { gameId } = await api.rematch(game.$id);
      navigate(`/game/${gameId}`);
    } catch (e) {
      setError(errorMessage(e));
      setRequesting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 sm:gap-5">
      <section
        className={`panel text-center ${won ? 'border-emerald-400/50 bg-emerald-950/50' : 'border-red-400/40 bg-red-950/40'}`}
        aria-live="polite"
      >
        <div className="text-4xl sm:text-5xl" aria-hidden="true">
          {game.winnerId === null ? '⚓' : won ? '🏆' : '🌊'}
        </div>
        <h1 className="mt-1 font-display text-3xl font-extrabold sm:mt-2 sm:text-4xl">
          {game.winnerId === null ? t.end.cancelled : won ? t.end.victory : t.end.defeat}
        </h1>
        <p className="mt-2 text-foam/85">{subtitle}</p>
        <p className="mt-1 text-sm text-foam/60">{t.end.shots(game.shotCount)}</p>

        {game.rematchGameId && (
          <div className="mx-auto mt-4 flex max-w-md flex-col items-stretch gap-3 rounded-xl border border-brass/60 bg-brass/10 p-3 sm:items-center sm:p-4">
            <p className="font-semibold text-brass">{t.end.rematchInvite}</p>
            <Link to={`/game/${game.rematchGameId}`} className="btn-primary">
              {t.end.rematchJoin}
            </Link>
          </div>
        )}

        <div className="mx-auto mt-4 flex max-w-md flex-col gap-2 sm:mt-5 sm:flex-row sm:justify-center sm:gap-3">
          {!game.rematchGameId && view.opponent && (
            <button type="button" className="btn-primary" onClick={rematch} disabled={requesting}>
              {requesting ? t.end.rematchCreating : t.end.rematch}
            </button>
          )}
          <Link to="/" className="btn-secondary">
            {t.common.newGame}
          </Link>
        </div>
        <p role="alert" className="mt-2 min-h-5 text-sm text-red-300">
          {error}
        </p>
      </section>

      {view.opponent && (
        <div className="grid gap-3 sm:gap-6 lg:grid-cols-2">
          <section className="panel flex flex-col items-center gap-2 p-2 sm:gap-3 sm:p-6" aria-labelledby="end-enemy">
            <h2 id="end-enemy" className="self-start font-display text-base font-bold sm:text-lg">
              {t.end.opponentFleet} — {view.opponent.name}
            </h2>
            <Grid
              title={t.end.opponentFleet}
              getCell={(x, y) => ({ ...boards.enemyCell(x, y), disabled: true })}
              inactive
            />
          </section>
          <section className="panel flex flex-col items-center gap-2 p-2 sm:gap-3 sm:p-6" aria-labelledby="end-mine">
            <h2 id="end-mine" className="self-start font-display text-base font-bold sm:text-lg">
              {t.battle.myFleet} — {view.me.name}
            </h2>
            <Grid title={t.battle.myFleet} getCell={boards.myCell} inactive />
            <div className="w-full">
              <ShotLog shots={shots} view={view} limit={5} />
            </div>
          </section>
        </div>
      )}
      <GridLegend />
    </div>
  );
}
