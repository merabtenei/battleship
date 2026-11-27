import { useState } from 'react';
import { useParams } from 'react-router';
import { isValidId } from '@shared/index.js';
import { t } from '../i18n';
import { useSession } from '../context/SessionContext';
import { useGame, usePlayerView, type GameRow, type PlayerView } from '../hooks/useGame';
import { api, errorMessage } from '../lib/api';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ShareLink } from '../components/ShareLink';
import { Spinner, StatusScreen } from '../components/StatusScreen';
import { JoinScreen } from './game/JoinScreen';
import { FleetPreview, PlacementScreen } from './game/PlacementScreen';
import { BattleScreen } from './game/BattleScreen';
import { EndScreen } from './game/EndScreen';

function ForfeitButton({ gameId }: { gameId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    setBusy(true);
    try {
      await api.forfeit(gameId);
      setOpen(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button
        type="button"
        className="btn text-sm text-red-300/90 hover:bg-red-950/40 hover:text-red-200"
        onClick={() => setOpen(true)}
      >
        <span aria-hidden="true">🏳</span> {t.battle.forfeit}
      </button>
      {error && <span className="text-sm text-red-300">{error}</span>}
      <ConfirmDialog
        open={open}
        title={t.battle.forfeitTitle}
        text={t.battle.forfeitText}
        confirmLabel={t.battle.forfeit}
        onConfirm={confirm}
        onClose={() => setOpen(false)}
        busy={busy}
      />
    </>
  );
}

/** Avant le combat : partage du lien (si l'adversaire n'est pas là), placement ou attente. */
function SetupPhase({
  game,
  view,
  myShips,
  onPlaced,
}: {
  game: GameRow;
  view: PlayerView;
  myShips: ReturnType<typeof useGame>['boards'][string] | undefined;
  onPlaced: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 sm:gap-5">
      {game.status === 'waiting' && (
        <section className="panel" aria-labelledby="waiting-title">
          <h1 id="waiting-title" className="flex items-center gap-3 font-display text-xl font-bold sm:text-2xl">
            <span className="inline-block size-3 shrink-0 animate-ping rounded-full bg-brass" aria-hidden="true" />
            {t.waiting.title}
          </h1>
          <p className="mt-1 mb-3 text-sm text-foam/75 sm:mb-4 sm:text-base">{t.waiting.text}</p>
          <ShareLink gameId={game.$id} hostName={view.me.name} />
        </section>
      )}

      {view.opponent && (
        <p className="text-center text-sm text-foam/75" role="status">
          {view.opponentReady
            ? t.placement.opponentReady(view.opponent.name)
            : t.placement.opponentPlacing(view.opponent.name)}
        </p>
      )}

      {view.myReady ? (
        <section className="panel flex flex-col items-center gap-4">
          <p className="flex items-center gap-3 text-lg font-semibold" role="status">
            <span
              className="size-5 animate-spin rounded-full border-2 border-sky-300/30 border-t-brass"
              aria-hidden="true"
            />
            {t.placement.waitingOpponent}
          </p>
          {myShips && <FleetPreview ships={myShips} />}
        </section>
      ) : (
        <PlacementScreen gameId={game.$id} onPlaced={onPlaced} />
      )}
    </div>
  );
}

function GameView({ gameId }: { gameId: string }) {
  const { user } = useSession();
  const { load, game, shots, boards, reload, applyShotResponse } = useGame(gameId);
  const [forcedFull, setForcedFull] = useState(false);
  const view = usePlayerView(game, user?.$id);

  if (forcedFull || load.kind === 'full') {
    return <StatusScreen icon="🚫" title={t.full.title} text={t.full.text} />;
  }
  if (load.kind === 'not-found') return <StatusScreen icon="🧭" title={t.notFound.title} text={t.notFound.text} />;
  if (load.kind === 'error') {
    return (
      <StatusScreen icon="⚠️" title={t.errorScreen.title} text={t.errors.NETWORK}>
        <button type="button" className="btn-primary" onClick={() => void reload()}>
          {t.common.retry}
        </button>
      </StatusScreen>
    );
  }
  if (load.kind === 'preview') {
    return (
      <JoinScreen
        gameId={gameId}
        hostName={load.hostName}
        onJoined={() => void reload()}
        onFull={() => setForcedFull(true)}
      />
    );
  }
  if (load.kind === 'loading' || !game) return <Spinner />;
  // Lisible mais pas joueur : cas théorique (permissions), on le traite comme une partie complète.
  if (!view) return <StatusScreen icon="🚫" title={t.full.title} text={t.full.text} />;

  const myShips = boards[view.me.id];
  const opponentShips = view.opponent ? (boards[view.opponent.id] ?? null) : null;
  const active = game.status === 'waiting' || game.status === 'placing' || game.status === 'playing';

  return (
    <div className="flex flex-col gap-4">
      {(game.status === 'waiting' || game.status === 'placing') && (
        <SetupPhase game={game} view={view} myShips={myShips} onPlaced={() => void reload()} />
      )}
      {game.status === 'playing' && (
        <BattleScreen
          game={game}
          view={view}
          shots={shots}
          myShips={myShips ?? []}
          onShot={(r) => applyShotResponse(r, view.me.id)}
        />
      )}
      {(game.status === 'finished' || game.status === 'abandoned') && (
        <EndScreen game={game} view={view} shots={shots} myShips={myShips ?? []} opponentShips={opponentShips} />
      )}
      {/* En bas de page : loin du pouce pendant le jeu, et protégé par une confirmation. */}
      {active && (
        <div className="flex flex-wrap items-center justify-center gap-3 lg:justify-end">
          <ForfeitButton gameId={gameId} />
        </div>
      )}
    </div>
  );
}

export function GamePage() {
  const { gameId = '' } = useParams();
  if (!isValidId(gameId)) return <StatusScreen icon="🧭" title={t.notFound.title} text={t.notFound.text} />;
  // `key` : repartir d'un état vierge en changeant de partie (revanche).
  return <GameView key={gameId} gameId={gameId} />;
}
