import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import type { Ctx } from '../domain/context';
import { AppError } from '../lib/errors';
import { uuid } from '../lib/crypto';
import { RowNotFound, UniqueViolation, VersionConflict } from '../infra/store/types';
import type { AppEnv } from './helpers';
import { accountRoutes } from './routes/account';
import { authRoutes } from './routes/auth';
import { commerceRoutes } from './routes/commerce';
import { gestionaleRoutes } from './routes/gestionale';
import { serviceRoutes } from './routes/service';
import { supportRoutes } from './routes/support';
import { diagnosisRoutes } from './routes/diagnosis';
import { organizationRoutes } from './routes/organizations';
import { systemRoutes } from './routes/system';
import { agentRoutes } from './routes/agent';

export function createApp(ctx: Ctx) {
  const app = new Hono<AppEnv>();

  app.use('*', async (c, next) => {
    c.set('requestId', c.req.header('x-request-id')?.slice(0, 64) || uuid());
    await next();
    c.header('x-request-id', c.get('requestId'));
  });
  app.use('*', secureHeaders());
  app.use(
    '*',
    cors({
      origin: (origin) => (ctx.config.CORS_ORIGINS.includes(origin) ? origin : null),
      allowHeaders: ['authorization', 'content-type', 'idempotency-key', 'x-request-id', 'x-agent-session'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      maxAge: 600,
    }),
  );
  app.use('/v1/integrations/*', bodyLimit({ maxSize: 15 * 1024 * 1024 }));
  app.use('/v1/*', async (c, next) => (c.req.path.startsWith('/v1/integrations/') ? next() : bodyLimit({ maxSize: 256 * 1024 })(c, next)));

  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } }, err.status as 400);
    }
    if (err instanceof UniqueViolation || err instanceof VersionConflict) {
      return c.json({ error: { code: 'conflict', message: 'I dati sono cambiati nel frattempo, riprova' } }, 409);
    }
    if (err instanceof RowNotFound) return c.json({ error: { code: 'not_found', message: 'Non trovato' } }, 404);
    ctx.log.error('Errore non gestito', { requestId: c.get('requestId'), path: c.req.path, error: err instanceof Error ? err.stack ?? err.message : String(err) });
    return c.json({ error: { code: 'internal', message: 'Si è verificato un errore. Riprova tra poco.' } }, 500);
  });
  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Risorsa inesistente' } }, 404));

  app.get('/health', (c) => c.json({ ok: true, store: ctx.store.driver }));
  for (const routes of [systemRoutes, authRoutes, accountRoutes, serviceRoutes, commerceRoutes, supportRoutes, diagnosisRoutes, organizationRoutes, gestionaleRoutes, agentRoutes]) {
    app.route('/v1', routes(ctx));
  }
  return app;
}

export type App = ReturnType<typeof createApp>;
