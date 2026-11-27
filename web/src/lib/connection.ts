import { useSyncExternalStore } from 'react';
import { realtime } from './appwrite';

/**
 * État de la connexion temps réel, partagé par toute l'application.
 * Le SDK reconnecte le WebSocket tout seul ; on suit les ouvertures/fermetures pour afficher « Reconnexion… »
 * et pour déclencher une resynchronisation complète quand la connexion revient.
 */
export type ConnectionStatus = 'online' | 'reconnecting' | 'offline';

let socketOpen = true;
let browserOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
let closedAt: number | null = null;
let shownStatus: ConnectionStatus = 'online';
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

const listeners = new Set<() => void>();
const resyncListeners = new Set<() => void>();

// Le SDK ferme et rouvre le socket à chaque changement d'abonnement : on n'affiche « Reconnexion… »
// que si la coupure dure plus d'une seconde, pour éviter un clignotement.
const GRACE_MS = 1000;

function compute(): ConnectionStatus {
  if (!browserOnline) return 'offline';
  if (!socketOpen && closedAt !== null && Date.now() - closedAt >= GRACE_MS) return 'reconnecting';
  return 'online';
}

function update() {
  const next = compute();
  if (next !== shownStatus) {
    shownStatus = next;
    listeners.forEach((l) => l());
  }
}

function triggerResync() {
  resyncListeners.forEach((l) => l());
}

realtime.onClose(() => {
  socketOpen = false;
  closedAt = Date.now();
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(update, GRACE_MS + 50);
});

realtime.onOpen(() => {
  const wasClosed = closedAt !== null;
  socketOpen = true;
  closedAt = null;
  clearTimeout(reconnectTimer);
  update();
  // Des événements ont pu être perdus pendant la coupure : on recharge tout depuis la base.
  if (wasClosed) triggerResync();
});

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    browserOnline = true;
    update();
    triggerResync();
  });
  window.addEventListener('offline', () => {
    browserOnline = false;
    update();
  });
  document.addEventListener('visibilitychange', () => {
    // Retour sur l'onglet (mobile en veille, etc.) : resynchronisation par précaution.
    if (document.visibilityState === 'visible') triggerResync();
  });
}

export function onResync(fn: () => void): () => void {
  resyncListeners.add(fn);
  return () => void resyncListeners.delete(fn);
}

export function useConnectionStatus(): ConnectionStatus {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    () => shownStatus,
    () => 'online',
  );
}
