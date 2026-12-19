import { Hono } from 'hono';
import { z } from 'zod';
import {
  AccountDeleteSchema,
  ConsentUpdateSchema,
  EmailSchema,
  PhoneStartSchema,
  ProfileUpdateSchema,
  PushTokenSchema,
} from '@bottega/shared';
import * as auth from '../../domain/auth';
import type { Ctx } from '../../domain/context';
import { getHome } from '../../domain/home';
import * as notifications from '../../domain/notifications';
import * as users from '../../domain/users';
import { actorOf, body, parse, rateLimit, requireAuth, type AppEnv } from '../helpers';

export function accountRoutes(ctx: Ctx) {
  const r = new Hono<AppEnv>();
  const now = () => ctx.clock.now().getTime();
  for (const p of ['/me', '/me/*', '/home', '/notifications', '/notifications/*', '/push-tokens']) r.use(p, requireAuth(ctx));

  r.get('/home', async (c) => c.json(await getHome(ctx, actorOf(c))));
  r.get('/me', async (c) => c.json(await users.getMe(ctx, actorOf(c))));
  r.patch('/me', async (c) => c.json(await users.updateProfile(ctx, actorOf(c), await body(c, ProfileUpdateSchema))));

  const otpLimit = rateLimit({ name: 'me-otp', max: 10, windowMs: 15 * 60_000, trustProxy: ctx.config.TRUST_PROXY, now });
  r.post('/me/phone', otpLimit, async (c) => c.json(await auth.startPhoneVerification(ctx, actorOf(c), (await body(c, PhoneStartSchema)).phone), 201));
  r.post('/me/phone/verify', async (c) => {
    const input = await body(c, z.object({ challengeId: z.string().min(1).max(64), code: z.string().regex(/^\d{6}$/, 'Il codice ha 6 cifre') }));
    return c.json(await auth.completePhoneVerification(ctx, actorOf(c), input.challengeId, input.code));
  });
  /** Codice di conferma per operazioni irreversibili (account senza password). */
  r.post('/me/reauth-code', otpLimit, async (c) => {
    const me = await users.getMe(ctx, actorOf(c));
    const email = parse(EmailSchema, me.email);
    return c.json(await auth.requestOtp(ctx, { channel: 'email', destination: email, purpose: 'reauth' }, actorOf(c)), 201);
  });

  r.get('/me/consents', async (c) => c.json(await users.listConsents(ctx, actorOf(c))));
  r.put('/me/consents', async (c) => {
    const input = await body(c, ConsentUpdateSchema);
    return c.json(await users.setConsent(ctx, actorOf(c), input.kind, input.granted));
  });
  r.get('/me/export', async (c) => {
    c.header('content-disposition', 'attachment; filename="bottega-tech-dati-personali.json"');
    c.header('cache-control', 'no-store');
    return c.json(await users.exportData(ctx, actorOf(c)));
  });
  r.delete('/me', async (c) => {
    const input = await body(c, AccountDeleteSchema);
    await users.deleteAccount(ctx, actorOf(c), input);
    return c.body(null, 204);
  });

  r.get('/notifications', async (c) => c.json(await notifications.listNotifications(ctx, actorOf(c), c.req.query('cursor'))));
  r.get('/notifications/unread-count', async (c) => c.json({ count: await notifications.unreadCount(ctx, actorOf(c).userId) }));
  r.post('/notifications/read-all', async (c) => c.json({ updated: await notifications.markAllRead(ctx, actorOf(c)) }));
  r.post('/notifications/:id/read', async (c) => c.json(await notifications.markRead(ctx, actorOf(c), c.req.param('id'))));

  r.post('/push-tokens', async (c) => {
    const input = await body(c, PushTokenSchema);
    await notifications.registerPushToken(ctx, actorOf(c), input.token, input.platform);
    return c.body(null, 204);
  });
  r.delete('/push-tokens', async (c) => {
    const input = await body(c, PushTokenSchema.pick({ token: true }));
    await notifications.revokePushToken(ctx, actorOf(c), input.token);
    return c.body(null, 204);
  });
  return r;
}
