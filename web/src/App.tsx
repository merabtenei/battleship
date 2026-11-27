import type { ReactNode } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { t } from './i18n';
import { SessionProvider, useSession } from './context/SessionContext';
import { Layout } from './components/Layout';
import { Spinner, StatusScreen } from './components/StatusScreen';
import { HomePage } from './pages/HomePage';
import { GamePage } from './pages/GamePage';
import { NotFoundPage } from './pages/NotFoundPage';

/** Rien ne s'affiche tant que la session anonyme n'est pas prête : toutes les pages en ont besoin. */
function SessionGate({ children }: { children: ReactNode }) {
  const { status, rateLimited, retry } = useSession();
  if (status === 'loading') return <Spinner label={t.session.creating} />;
  if (status === 'error') {
    return (
      <StatusScreen icon="⚠️" title={t.session.failed} text={rateLimited ? t.session.rateLimited : t.errors.NETWORK}>
        <button type="button" className="btn-primary" onClick={retry}>
          {t.common.retry}
        </button>
      </StatusScreen>
    );
  }
  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <Layout>
          <SessionGate>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/game/:gameId" element={<GamePage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </SessionGate>
        </Layout>
      </SessionProvider>
    </BrowserRouter>
  );
}
