import { useId, useState, type FormEvent } from 'react';
import { NAME_MAX, NAME_MIN, sanitizeName } from '@shared/index.js';
import { t } from '../i18n';

/** Saisie du pseudo + bouton d'action. Le pseudo est nettoyé avec la même fonction que côté serveur. */
export function NameForm({
  initialName,
  submitLabel,
  busyLabel,
  onSubmit,
  error,
}: {
  initialName: string;
  submitLabel: string;
  busyLabel: string;
  onSubmit: (name: string) => Promise<void>;
  error?: string | null;
}) {
  const id = useId();
  const [value, setValue] = useState(initialName);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const clean = sanitizeName(value);
  const showInvalid = touched && !clean;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!clean || busy) return;
    setBusy(true);
    try {
      await onSubmit(clean);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <label htmlFor={id} className="font-semibold">
        {t.name.label}
      </label>
      <input
        id={id}
        className="input"
        value={value}
        maxLength={NAME_MAX + 10}
        autoComplete="nickname"
        placeholder={t.name.placeholder}
        aria-invalid={showInvalid || undefined}
        aria-describedby={`${id}-help`}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => setTouched(true)}
      />
      <p id={`${id}-help`} className={`text-sm ${showInvalid ? 'text-red-300' : 'text-foam/60'}`}>
        {showInvalid ? t.name.invalid(NAME_MIN, NAME_MAX) : t.name.help(NAME_MIN, NAME_MAX)}
      </p>
      <button type="submit" className="btn-primary text-lg" disabled={busy}>
        {busy ? busyLabel : submitLabel}
      </button>
      <p role="alert" className="min-h-6 text-sm text-red-300">
        {error}
      </p>
    </form>
  );
}
