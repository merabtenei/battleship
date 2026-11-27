import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppwriteException, type Models } from 'appwrite';
import { account } from '../lib/appwrite';

type User = Models.User<Models.Preferences>;

interface SessionState {
  status: 'loading' | 'ready' | 'error';
  /** Le serveur limite la création de sessions anonymes (50 par heure et par adresse IP). */
  rateLimited: boolean;
  user: User | null;
  /** Enregistre le pseudo sur le compte (pré-rempli aux visites suivantes). */
  saveName: (name: string) => Promise<void>;
  retry: () => void;
}

const SessionContext = createContext<SessionState | null>(null);

// Une seule tentative en vol, même si React monte deux fois le composant (mode Strict).
let inflight: Promise<User> | null = null;

function ensureSession(): Promise<User> {
  inflight ??= (async () => {
    try {
      return await account.get();
    } catch (e) {
      if (!(e instanceof AppwriteException) || e.code !== 401) throw e;
    }
    // Aucune session : on en crée une, anonyme, sans rien demander.
    await account.createAnonymousSession();
    return account.get();
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionState['status']>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [rateLimited, setRateLimited] = useState(false);

  useEffect(() => {
    let alive = true;
    ensureSession()
      .then((u) => {
        if (!alive) return;
        setUser(u);
        setStatus('ready');
      })
      .catch((e: unknown) => {
        console.error('Session impossible', e);
        if (!alive) return;
        setRateLimited(e instanceof AppwriteException && e.code === 429);
        setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const saveName = useCallback(
    async (name: string) => {
      if (user?.name === name) return;
      const updated = await account.updateName({ name });
      setUser(updated);
    },
    [user?.name],
  );

  const retry = useCallback(() => {
    setStatus('loading');
    setAttempt((n) => n + 1);
  }, []);

  return (
    <SessionContext.Provider value={{ status, rateLimited, user, saveName, retry }}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession doit être utilisé dans <SessionProvider>');
  return ctx;
}
