import { useEffect, useMemo, useState } from 'react';
import { FLEET, coordLabel, type ShipType } from '@shared/index.js';
import { t } from '../../i18n';
import { play } from '../../lib/sound';
import { parseLastShot } from '../../hooks/useBoardViews';
import type { PlayerView, ShotRow } from '../../hooks/useGame';

/** Journal des derniers coups, du plus récent au plus ancien. */
export function ShotLog({ shots, view, limit = 8 }: { shots: ShotRow[]; view: PlayerView; limit?: number }) {
  const recent = shots.slice(-limit).reverse();
  return (
    <section aria-labelledby="log-title">
      <h3 id="log-title" className="mb-2 text-sm font-semibold uppercase tracking-wider text-foam/70">
        {t.battle.log}
      </h3>
      {recent.length === 0 ? (
        <p className="text-sm text-foam/60">{t.battle.noShots}</p>
      ) : (
        <ol className="flex flex-col gap-1 text-sm" aria-live="polite">
          {recent.map((s) => {
            const mine = s.shooterId === view.me.id;
            const result =
              s.result === 'sunk' && s.sunkShipType
                ? `${t.result.sunk} (${t.ships[s.sunkShipType]})`
                : t.result[s.result];
            return (
              <li
                key={s.seq}
                className={`flex items-center gap-2 rounded-lg px-2 py-1 ${mine ? 'bg-sky-400/10' : 'bg-white/5'}`}
              >
                <span
                  aria-hidden="true"
                  className={
                    s.result === 'miss' ? 'text-sky-300' : s.result === 'hit' ? 'text-orange-400' : 'text-red-400'
                  }
                >
                  {s.result === 'miss' ? '○' : s.result === 'hit' ? '✕' : '✖'}
                </span>
                <span>
                  {t.battle.shotLine(
                    mine ? t.common.you : (view.opponent?.name ?? t.common.opponent),
                    coordLabel(s.x, s.y),
                    result,
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** État de la flotte ennemie : quels navires sont déjà coulés. */
export function EnemyFleetStatus({ sunk }: { sunk: ShipType[] }) {
  return (
    <section aria-labelledby="enemy-fleet-title">
      <h3
        id="enemy-fleet-title"
        className="mb-2 flex justify-between text-sm font-semibold uppercase tracking-wider text-foam/70"
      >
        <span>{t.battle.enemyFleet}</span>
        <span>{t.battle.sunkCount(sunk.length, FLEET.length)}</span>
      </h3>
      <ul className="flex flex-wrap gap-2 text-sm">
        {FLEET.map(({ type, size }) => {
          const isSunk = sunk.includes(type);
          return (
            <li
              key={type}
              className={`rounded-lg border px-2 py-1 ${isSunk ? 'border-red-400/40 bg-red-950/40 text-red-200 line-through' : 'border-sky-300/20 text-foam/85'}`}
            >
              {t.ships[type]} ({size}){isSunk && <span className="sr-only"> : {t.cell.sunk}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Retour visuel et sonore à chaque nouveau coup (le sien ou celui de l'adversaire), piloté par `lastShot` :
 * fonctionne donc aussi pour les coups reçus en temps réel.
 */
export function ShotFeedback({ lastShotJson, myId }: { lastShotJson: string | null; myId: string }) {
  const last = useMemo(() => parseLastShot(lastShotJson), [lastShotJson]);
  // Le coup déjà présent au montage (rechargement de page) ne déclenche pas d'animation.
  const [shownSeq, setShownSeq] = useState(() => last?.seq ?? null);
  const [toast, setToast] = useState<{ key: number; text: string; tone: 'miss' | 'hit' | 'sunk' } | null>(null);

  // Nouveau coup : on ajuste l'état pendant le rendu (motif recommandé par React plutôt qu'un effet).
  if (last && last.seq !== shownSeq) {
    const mine = last.by === myId;
    const ship = last.sunkShip ? t.ships[last.sunkShip] : '';
    const text =
      last.result === 'sunk'
        ? mine
          ? t.feedback.youSunk(ship)
          : t.feedback.theySunk(ship)
        : `${coordLabel(last.x, last.y)} · ${t.result[last.result]}`;
    setShownSeq(last.seq);
    setToast({ key: last.seq, text, tone: last.result });
  }

  // Effets externes : son, puis disparition du message.
  useEffect(() => {
    if (!toast) return;
    play(toast.tone);
    const timer = setTimeout(() => setToast(null), 1800);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;
  const colors = {
    miss: 'bg-sky-900/95 border-sky-300/50 text-sky-100',
    hit: 'bg-orange-600/95 border-orange-200 text-white',
    sunk: 'bg-red-800/95 border-red-200 text-white',
  }[toast.tone];
  return (
    <div
      key={toast.key}
      className={`feedback-toast rounded-2xl border-2 px-5 py-3 text-xl font-extrabold shadow-2xl ${colors}`}
    >
      {toast.text}
    </div>
  );
}
