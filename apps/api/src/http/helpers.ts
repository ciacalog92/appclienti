import type { Context, MiddlewareHandler } from 'hono';
import type { z } from 'zod';
import { authenticate } from '../domain/auth';
import type { Actor, Ctx } from '../domain/context';
import { BadRequest, RateLimited, Unauthorized, Validation } from '../lib/errors';

export type AppEnv = { Variables: { actor: Actor; requestId: string; rawBody: string } };

/** Valida con zod e trasforma gli errori in messaggi per campo. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= issue.message;
  }
  throw Validation(Object.values(fields)[0] ?? 'Dati non validi', { fields });
}

export async function body<S extends z.ZodType>(c: Context<AppEnv>, schema: S): Promise<z.output<S>> {
  let data: unknown;
  try {
    const text = c.get('rawBody') ?? (await c.req.text());
    data = text ? JSON.parse(text) : {};
  } catch {
    throw BadRequest('JSON non valido');
  }
  return parse(schema, data);
}

export const actorOf = (c: Context<AppEnv>): Actor => c.get('actor');

export function requireAuth(ctx: Ctx): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const header = c.req.header('authorization') ?? '';
    const m = /^Bearer\s+(.+)$/i.exec(header);
    if (!m) throw Unauthorized();
    c.set('actor', await authenticate(ctx, m[1]!));
    await next();
  };
}

export function clientIp(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const xff = c.req.header('x-forwarded-for');
    if (xff) return xff.split(',')[0]!.trim();
  }
  const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined;
  return env?.incoming?.socket?.remoteAddress ?? 'local';
}

/**
 * Limite di richieste in memoria (finestra fissa). Con più istanze dell'API va
 * sostituito con un archivio condiviso; i limiti per destinatario degli OTP
 * sono già nel database.
 */
export function rateLimit(opts: { name: string; max: number; windowMs: number; trustProxy: boolean; now: () => number }): MiddlewareHandler<AppEnv> {
  const hits = new Map<string, { count: number; reset: number }>();
  return async (c, next) => {
    const key = `${opts.name}:${clientIp(c, opts.trustProxy)}`;
    const now = opts.now();
    const entry = hits.get(key);
    if (!entry || entry.reset <= now) hits.set(key, { count: 1, reset: now + opts.windowMs });
    else if (++entry.count > opts.max) throw RateLimited();
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    await next();
  };
}
