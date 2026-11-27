import { useState } from 'react';
import { t } from '../../i18n';
import { useSession } from '../../context/SessionContext';
import { ApiCallError, api, errorMessage } from '../../lib/api';
import { NameForm } from '../../components/NameForm';

/** Second joueur : on n'a pas encore accès à la partie, la function renvoie seulement le pseudo de l'hôte. */
export function JoinScreen({
  gameId,
  hostName,
  onJoined,
  onFull,
}: {
  gameId: string;
  hostName: string;
  onJoined: () => void;
  onFull: () => void;
}) {
  const { user, saveName } = useSession();
  const [error, setError] = useState<string | null>(null);

  const join = async (name: string) => {
    setError(null);
    try {
      await saveName(name).catch(() => undefined);
      await api.joinGame(gameId, name);
      onJoined();
    } catch (e) {
      if (e instanceof ApiCallError && e.code === 'GAME_FULL') onFull();
      else setError(errorMessage(e));
    }
  };

  return (
    <section className="panel mx-auto mt-8 max-w-md">
      <p className="text-sm font-semibold uppercase tracking-wider text-brass">{t.join.title}</p>
      <h1 className="mt-1 font-display text-2xl font-bold">{t.join.invitedBy(hostName)}</h1>
      <div className="mt-6">
        <NameForm
          initialName={user?.name ?? ''}
          submitLabel={t.join.cta}
          busyLabel={t.join.joining}
          onSubmit={join}
          error={error}
        />
      </div>
    </section>
  );
}
