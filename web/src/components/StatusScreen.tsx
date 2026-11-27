import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { t } from '../i18n';

export function Spinner({ label = t.common.loading }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-4 py-16 text-foam/80">
      <span
        className="size-10 animate-spin rounded-full border-4 border-sky-300/30 border-t-brass"
        aria-hidden="true"
      />
      <span>{label}</span>
    </div>
  );
}

/** Écran plein pour les états « introuvable », « complète », « erreur » : jamais d'écran blanc. */
export function StatusScreen({
  icon,
  title,
  text,
  children,
}: {
  icon: string;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <section className="panel mx-auto mt-10 max-w-lg text-center">
      <div className="text-5xl" aria-hidden="true">
        {icon}
      </div>
      <h1 className="mt-3 font-display text-2xl font-bold">{title}</h1>
      {text && <p className="mt-2 text-foam/80">{text}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {children ?? (
          <Link to="/" className="btn-primary">
            {t.common.newGame}
          </Link>
        )}
      </div>
    </section>
  );
}
