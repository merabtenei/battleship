import { Client, Functions, TablesDB, AppwriteException } from 'node-appwrite';
import type { ApiResponse, ErrorCode } from '@shared/index.js';

export const ENDPOINT = process.env.APPWRITE_ENDPOINT ?? 'https://xaw.gouraya.app/v1';
export const PROJECT = process.env.APPWRITE_PROJECT_ID ?? 'battleship';

export interface Player {
  label: string;
  userId: string;
  session: string;
  db: TablesDB;
  call: <T = any>(functionId: string, body: unknown) => Promise<ApiResponse<T>>;
}

/** Crée une session anonyme comme le ferait un navigateur, et un client qui agit avec cette session. */
export async function newPlayer(label: string): Promise<Player> {
  const res = await fetch(`${ENDPOINT}/account/sessions/anonymous`, {
    method: 'POST',
    headers: { 'X-Appwrite-Project': PROJECT },
  });
  if (!res.ok) throw new Error(`session anonyme impossible (${res.status}) : ${await res.text()}`);
  const body = (await res.json()) as { userId: string };
  const fallback = JSON.parse(res.headers.get('x-fallback-cookies') ?? '{}') as Record<string, string>;
  const session = fallback[`a_session_${PROJECT}`];
  if (!session) throw new Error('cookie de session introuvable');

  const client = new Client().setEndpoint(ENDPOINT).setProject(PROJECT).setSession(session);
  const functions = new Functions(client);
  return {
    label,
    userId: body.userId,
    session,
    db: new TablesDB(client),
    async call(functionId, payload) {
      const ex = await functions.createExecution({ functionId, body: JSON.stringify(payload), async: false });
      try {
        return JSON.parse(ex.responseBody);
      } catch {
        // Exécution refusée par la plateforme (pas par notre code) : on la remonte comme une erreur typée.
        return {
          ok: false,
          error: {
            code: 'PLATFORM' as ErrorCode,
            message: `${ex.status} ${ex.responseStatusCode} ${ex.errors}`.trim(),
          },
        };
      }
    },
  };
}

export function expectOk<T>(r: ApiResponse<T>, what: string): T {
  if (!r.ok) throw new Error(`${what} : attendu ok, reçu ${r.error.code} (${r.error.message})`);
  return r.data;
}

export function errorCode(r: ApiResponse<unknown>): ErrorCode | 'OK' {
  return r.ok ? 'OK' : r.error.code;
}

/** Lance une opération qui DOIT être refusée par Appwrite (permissions). Renvoie le code HTTP. */
export async function denied(op: () => Promise<unknown>): Promise<number> {
  try {
    await op();
  } catch (e) {
    if (e instanceof AppwriteException) return e.code;
    throw e;
  }
  return 200;
}

export interface Listener {
  events: Array<{ events: string[]; channels: string[]; payload: Record<string, unknown> }>;
  close: () => void;
}

/** Abonnement Realtime brut (protocole d'Appwrite 1.9.0 : canaux dans l'URL, puis authentification par message). */
export function listen(session: string, channels: string[]): Promise<Listener> {
  const qs = [`project=${PROJECT}`, ...channels.map((c) => `channels[]=${encodeURIComponent(c)}`)].join('&');
  const ws = new WebSocket(`${ENDPOINT.replace(/^http/, 'ws')}/realtime?${qs}`);
  const events: Listener['events'] = [];
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Realtime : pas d’authentification')), 10_000);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.type === 'connected') ws.send(JSON.stringify({ type: 'authentication', data: { session } }));
      if (msg.type === 'response' && msg.data?.to === 'authentication') {
        clearTimeout(timer);
        if (!msg.data.success) return reject(new Error('Realtime : authentification refusée'));
        resolve({ events, close: () => ws.close() });
      }
      if (msg.type === 'event') events.push(msg.data);
      if (msg.type === 'error') reject(new Error(`Realtime : ${JSON.stringify(msg.data)}`));
    };
    ws.onerror = () => reject(new Error('Realtime : erreur WebSocket'));
  });
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
