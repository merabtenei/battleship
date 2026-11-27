import { useEffect, useRef } from 'react';
import { t } from '../i18n';

/** Boîte de confirmation accessible basée sur <dialog> (focus piégé, Échap pour fermer). */
export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  onConfirm,
  onClose,
  busy,
}: {
  open: boolean;
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="confirm-title"
      className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-sky-300/20 bg-navy p-6 text-foam shadow-2xl backdrop:bg-abyss/80"
    >
      <h2 id="confirm-title" className="font-display text-xl font-bold">
        {title}
      </h2>
      <p className="mt-2 text-foam/80">{text}</p>
      <div className="mt-6 flex justify-end gap-3">
        <button type="button" className="btn-secondary" onClick={onClose} autoFocus>
          {t.common.cancel}
        </button>
        <button type="button" className="btn-danger" onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
