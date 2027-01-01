import { Hono } from 'hono';
import { LoginSchema, OAuthSchema, OtpRequestSchema, OtpVerifySchema, RefreshSchema, RegisterSchema } from '@bottega/shared';
import * as auth from '../../domain/auth';
import type { Ctx } from '../../domain/context';
import { actorOf, body, rateLimit, requireAuth, type AppEnv } from '../helpers';

export function authRoutes(ctx: Ctx) {
  const r = new Hono<AppEnv>();
  const now = () => ctx.clock.now().getTime();
  const strict = rateLimit({ name: 'auth', max: 20, windowMs: 15 * 60_000, trustProxy: ctx.config.TRUST_PROXY, now });

  r.post('/auth/register', strict, async (c) => c.json(await auth.register(ctx, await body(c, RegisterSchema)), 201));
  r.post('/auth/login', strict, async (c) => c.json(await auth.login(ctx, await body(c, LoginSchema))));
  r.post('/auth/otp/request', strict, async (c) => {
    const input = await body(c, OtpRequestSchema);
    if (input.purpose !== 'login') return c.json({ error: { code: 'bad_request', message: 'Usa gli endpoint del profilo' } }, 400);
    return c.json(await auth.requestOtp(ctx, input), 201);
  });
  r.post('/auth/otp/verify', strict, async (c) => c.json(await auth.verifyOtpLogin(ctx, await body(c, OtpVerifySchema))));
  r.post('/auth/oauth', strict, async (c) => c.json(await auth.oauthLogin(ctx, await body(c, OAuthSchema))));
  r.post('/auth/refresh', rateLimit({ name: 'refresh', max: 60, windowMs: 15 * 60_000, trustProxy: ctx.config.TRUST_PROXY, now }), async (c) =>
    c.json(await auth.refresh(ctx, (await body(c, RefreshSchema)).refreshToken)),
  );

  r.use('/auth/logout', requireAuth(ctx));
  r.use('/auth/logout-all', requireAuth(ctx));
  r.use('/auth/sessions', requireAuth(ctx));
  r.use('/auth/sessions/*', requireAuth(ctx));
  r.post('/auth/logout', async (c) => {
    await auth.logout(ctx, actorOf(c));
    return c.body(null, 204);
  });
  r.post('/auth/logout-all', async (c) => c.json({ revokedSessions: await auth.logoutAll(ctx, actorOf(c).userId) }));
  r.get('/auth/sessions', async (c) => c.json(await auth.listSessions(ctx, actorOf(c))));
  r.delete('/auth/sessions/:id', async (c) => {
    await auth.revokeOtherSession(ctx, actorOf(c), c.req.param('id'));
    return c.body(null, 204);
  });
  return r;
}
