import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { t } from '../i18n';
import { useConnectionStatus } from '../lib/connection';
import { isSoundEnabled, onSoundChange, setSoundEnabled } from '../lib/sound';

function SoundToggle() {
  const [on, setOn] = useState(isSoundEnabled);
  useEffect(() => onSoundChange(setOn), []);
  return (
    <button
      type="button"
      className="btn-ghost text-sm"
      aria-pressed={on}
      title={t.sound.toggle}
      onClick={() => setSoundEnabled(!on)}
    >
      <span aria-hidden="true">{on ? '🔊' : '🔇'}</span>
      <span className="hidden sm:inline">{on ? t.sound.on : t.sound.off}</span>
      <span className="sr-only sm:hidden">{on ? t.sound.on : t.sound.off}</span>
    </button>
  );
}

function ConnectionBanner() {
  const status = useConnectionStatus();
  if (status === 'online') return null;
  return (
    <div
      role="status"
      className="safe-top sticky top-0 z-40 flex items-center justify-center gap-2 bg-amber-500 px-4 pb-2 text-sm font-semibold text-abyss"
    >
      <span
        className="inline-block size-3 animate-spin rounded-full border-2 border-abyss border-t-transparent"
        aria-hidden="true"
      />
      {status === 'offline' ? t.connection.offline : t.connection.reconnecting}
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <ConnectionBanner />
      <header className="safe-x safe-top mx-auto flex w-full max-w-6xl items-center justify-between pb-1 sm:py-3">
        <Link
          to="/"
          className="flex items-center gap-2 rounded-lg font-display text-lg font-bold tracking-wide text-foam sm:text-xl"
        >
          <img src="/favicon.svg" alt="" className="size-7 sm:size-8" />
          {t.appName}
        </Link>
        <SoundToggle />
      </header>
      <main className="safe-x safe-bottom mx-auto w-full max-w-6xl flex-1 sm:pb-10">{children}</main>
    </div>
  );
}
