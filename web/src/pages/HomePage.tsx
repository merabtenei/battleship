import { useState } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../i18n';
import { useSession } from '../context/SessionContext';
import { api, errorMessage } from '../lib/api';
import { NameForm } from '../components/NameForm';

export function HomePage() {
  const { user, saveName } = useSession();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  const create = async (name: string) => {
    setError(null);
    try {
      await saveName(name).catch(() => undefined); // le pseudo de la partie est envoyé à la function de toute façon
      const { gameId } = await api.createGame(name);
      navigate(`/game/${gameId}`);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <div className="mx-auto mt-6 grid max-w-4xl items-center gap-8 md:mt-14 md:grid-cols-2">
      <section>
        <h1 className="font-display text-4xl font-extrabold leading-tight text-white sm:text-5xl">{t.home.title}</h1>
        <p className="mt-3 text-lg text-foam/85">{t.tagline}</p>
        <p className="mt-4 text-foam/75">{t.home.intro}</p>
        <p className="mt-4 text-sm text-foam/60">{t.home.rules}</p>
      </section>
      <section className="panel">
        <NameForm
          initialName={user?.name ?? ''}
          submitLabel={t.home.create}
          busyLabel={t.home.creating}
          onSubmit={create}
          error={error}
        />
      </section>
    </div>
  );
}
