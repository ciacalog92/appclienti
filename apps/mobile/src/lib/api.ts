import type { ApiErrorDTO, AuthResultDTO } from '@bottega/shared';
import { API_URL } from './config';
import { clearSession, loadSession, saveSession, type StoredSession } from './tokens';

/**
 * Client HTTP dell'app. Nessuna logica di business: invia richieste, allega il
 * token, lo rinnova una sola volta alla volta (single-flight) e trasforma gli
 * errori dell'API in `ApiError` con il messaggio già in italiano.
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorDTO['error']['code'] | 'network',
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

type Listener = () => void;
let onSessionExpired: Listener = () => {};

/** L'AuthProvider si registra qui per sapere quando la sessione non è più valida. */
export function setSessionExpiredListener(l: Listener) {
  onSessionExpired = l;
}

export async function storeAuthResult(r: AuthResultDTO): Promise<void> {
  await saveSession({
    accessToken: r.accessToken,
    refreshToken: r.refreshToken,
    accessExpiresAt: Date.now() + (r.expiresIn - 30) * 1000,
  });
}

let refreshing: Promise<StoredSession | null> | null = null;

/** Rinnova i token. Più richieste in parallelo condividono lo stesso rinnovo. */
export function refreshSession(): Promise<StoredSession | null> {
  refreshing ??= (async () => {
    const current = await loadSession();
    if (!current) return null;
    try {
      const res = await fetch(`${API_URL}/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });
      if (res.status === 401 || res.status === 403) {
        await clearSession();
        onSessionExpired();
        return null;
      }
      if (!res.ok) return null;
      const result = (await res.json()) as AuthResultDTO;
      await storeAuthResult(result);
      return loadSession();
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export interface RequestOptions {
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  idempotencyKey?: string;
  /** false per le chiamate pubbliche (login, registrazione, meta). */
  auth?: boolean;
  signal?: AbortSignal;
}

async function send(method: string, path: string, opts: RequestOptions, token: string | null): Promise<Response> {
  const url = new URL(`${API_URL}/v1${path}`);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { accept: 'application/json' };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;
  try {
    return await fetch(url.toString(), {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'network', 'Connessione non disponibile. Controlla la rete e riprova.');
  }
}

export async function api<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const needsAuth = opts.auth !== false;
  let session = needsAuth ? await loadSession() : null;
  if (needsAuth && session && session.accessExpiresAt <= Date.now()) session = (await refreshSession()) ?? session;

  let res = await send(method, path, opts, session?.accessToken ?? null);
  if (res.status === 401 && needsAuth && session) {
    const renewed = await refreshSession();
    if (renewed) res = await send(method, path, opts, renewed.accessToken);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data: unknown = text ? safeJson(text) : undefined;
  if (!res.ok) {
    const err = (data as ApiErrorDTO | undefined)?.error;
    if (res.status === 401 && needsAuth) {
      await clearSession();
      onSessionExpired();
    }
    throw new ApiError(res.status, err?.code ?? 'internal', err?.message ?? 'Qualcosa non ha funzionato. Riprova tra poco.', err?.details);
  }
  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export const get = <T>(path: string, opts?: RequestOptions) => api<T>('GET', path, opts);
export const post = <T>(path: string, body?: unknown, opts?: RequestOptions) => api<T>('POST', path, { ...opts, body: body ?? {} });
export const put = <T>(path: string, body?: unknown, opts?: RequestOptions) => api<T>('PUT', path, { ...opts, body: body ?? {} });
export const patch = <T>(path: string, body?: unknown, opts?: RequestOptions) => api<T>('PATCH', path, { ...opts, body: body ?? {} });
export const del = <T>(path: string, body?: unknown, opts?: RequestOptions) => api<T>('DELETE', path, { ...opts, body });

/** Messaggio leggibile per qualunque errore. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return 'Qualcosa non ha funzionato. Riprova tra poco.';
}
