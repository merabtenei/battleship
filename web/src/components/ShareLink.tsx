import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { t } from '../i18n';

export function ShareLink({ gameId, hostName }: { gameId: string; hostName: string }) {
  const url = `${window.location.origin}/game/${gameId}`;
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);
  const [showQr, setShowQr] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied('ok');
    } catch {
      inputRef.current?.select();
      setCopied('fail');
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2500);
  };

  const share = async () => {
    try {
      await navigator.share({ title: t.waiting.shareTitle, text: t.waiting.shareText(hostName), url });
    } catch {
      /* partage annulé par l'utilisateur */
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <label className="text-sm font-semibold text-foam/80" htmlFor="share-url">
        {t.waiting.linkLabel}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="share-url"
          ref={inputRef}
          readOnly
          value={url}
          // 16 px minimum : évite le zoom automatique d'iOS au focus.
          className="input truncate font-mono text-base"
          onFocus={(e) => e.currentTarget.select()}
        />
        <div className="flex gap-2">
          {/* Sur téléphone, le partage natif (messagerie, SMS…) est l'action principale. */}
          {canShare && (
            <button type="button" className="btn-primary flex-1 sm:flex-none" onClick={share}>
              <span aria-hidden="true">↗</span>
              {t.waiting.share}
            </button>
          )}
          <button
            type="button"
            className={`${canShare ? 'btn-secondary' : 'btn-primary'} flex-1 sm:flex-none`}
            onClick={copy}
          >
            <span aria-hidden="true">{copied === 'ok' ? '✓' : '⧉'}</span>
            {copied === 'ok' ? t.waiting.copied : t.waiting.copy}
          </button>
        </div>
      </div>
      {copied && (
        <p role="status" className="text-sm text-emerald-300">
          {copied === 'ok' ? t.waiting.copied : t.waiting.copyFailed}
        </p>
      )}
      <button
        type="button"
        className="btn-ghost self-center text-sm sm:self-start"
        aria-expanded={showQr}
        onClick={() => setShowQr((v) => !v)}
      >
        {showQr ? t.waiting.hideQr : t.waiting.showQr}
      </button>
      {showQr && (
        <div className="self-center rounded-xl bg-white p-3 sm:self-start">
          <QRCodeSVG value={url} size={168} title={t.waiting.qr} />
        </div>
      )}
    </div>
  );
}
