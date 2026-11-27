import { Client, TablesDB, AppwriteException } from 'node-appwrite';
import { RATE_LIMIT, type ApiResponse } from '@shared/index.js';
import { GameError, RetryableConflict } from './errors.js';
import { RateLimiter } from './rate-limit.js';

/** Sous-ensemble du contexte passé par le runtime Node d'Appwrite. */
export interface AppwriteContext {
  req: {
    headers: Record<string, string | undefined>;
    method: string;
    bodyText?: string;
    body?: unknown;
  };
  res: { json: (body: unknown, status?: number, headers?: Record<string, string>) => unknown };
  log: (msg: unknown) => void;
  error: (msg: unknown) => void;
}

export interface HandlerContext {
  /** Identité de l'appelant, issue exclusivement de l'en-tête `x-appwrite-user-id`. */
  userId: string;
  body: Record<string, unknown>;
  db: TablesDB;
  log: (msg: string) => void;
  error: (msg: string) => void;
}

interface Options {
  /** Les functions planifiées (cron) n'ont pas d'utilisateur. */
  requireUser?: boolean;
  rateLimit?: boolean;
}

// Persiste entre les exécutions tant que le conteneur reste chaud (meilleur effort).
const limiter = new RateLimiter(RATE_LIMIT.max, RATE_LIMIT.windowMs);

export function createDb(req: AppwriteContext['req']): TablesDB {
  // Clé API dynamique générée par Appwrite pour cette exécution, limitée aux scopes de la function.
  const key = req.headers['x-appwrite-key'] ?? process.env.APPWRITE_FUNCTION_API_KEY;
  const endpoint = process.env.APPWRITE_FUNCTION_API_ENDPOINT;
  const project = process.env.APPWRITE_FUNCTION_PROJECT_ID;
  if (!key || !endpoint || !project) throw new Error('Configuration Appwrite manquante dans la function');
  return new TablesDB(new Client().setEndpoint(endpoint).setProject(project).setKey(key));
}

function parseBody(req: AppwriteContext['req']): Record<string, unknown> {
  const raw = typeof req.bodyText === 'string' ? req.bodyText : typeof req.body === 'string' ? req.body : '';
  if (raw.length > 10_000) throw new GameError('BAD_REQUEST', 'Requête trop volumineuse');
  if (!raw.trim()) {
    return typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
    return parsed as Record<string, unknown>;
  } catch {
    throw new GameError('BAD_REQUEST', 'Le corps de la requête doit être un objet JSON');
  }
}

/**
 * Enveloppe commune : parse le corps, authentifie via `x-appwrite-user-id`, applique la limite de débit,
 * et convertit toute erreur en réponse JSON `{ ok: false, error: { code, message } }`.
 */
export function defineFunction<T>(name: string, impl: (ctx: HandlerContext) => Promise<T>, options: Options = {}) {
  const { requireUser = true, rateLimit = true } = options;

  return async ({ req, res, log, error }: AppwriteContext) => {
    const started = Date.now();
    const userId = (req.headers['x-appwrite-user-id'] ?? '').trim();
    const reply = (body: ApiResponse<T>, status: number) => {
      log(`[${name}] user=${userId || '-'} status=${status} ${Date.now() - started}ms`);
      return res.json(body, status);
    };

    try {
      if (requireUser && !userId) throw new GameError('UNAUTHENTICATED', 'Session requise');
      if (rateLimit && userId && !limiter.hit(userId)) {
        throw new GameError('RATE_LIMITED', 'Trop de requêtes, réessaie dans un instant');
      }
      const body = parseBody(req);
      const data = await impl({
        userId,
        body,
        db: createDb(req),
        log: (m) => log(`[${name}] ${m}`),
        error: (m) => error(`[${name}] ${m}`),
      });
      return reply({ ok: true, data }, 200);
    } catch (e) {
      if (e instanceof GameError) {
        return reply({ ok: false, error: { code: e.code, message: e.message } }, e.status);
      }
      if (e instanceof RetryableConflict) {
        return reply({ ok: false, error: { code: 'CONFLICT', message: 'Action concurrente, réessaie' } }, 409);
      }
      const detail = e instanceof AppwriteException ? `${e.code} ${e.type} ${e.message}` : String(e);
      error(`[${name}] erreur inattendue : ${detail}`);
      if (e instanceof Error && e.stack) error(e.stack);
      return reply({ ok: false, error: { code: 'INTERNAL', message: 'Erreur interne du serveur' } }, 500);
    }
  };
}
