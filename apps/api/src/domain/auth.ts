import { jwtVerify, SignJWT } from 'jose';
import {
  CONSENT_KINDS,
  EmailSchema,
  PhoneSchema,
  type AuthResultDTO,
  type DeviceInfo,
  type LoginInput,
  type MeDTO,
  type OAuthInput,
  type OtpChallengeDTO,
  type OtpRequestInput,
  type OtpVerifyInput,
  type RegisterInput,
  type SessionDTO,
} from '@bottega/shared';
import { hashPassword, hmacHex, numericCode, randomToken, safeEqual, sha256, uuid, verifyPassword } from '../lib/crypto';
import { BadRequest, Conflict, NotFound, RateLimited, Unauthorized, Validation } from '../lib/errors';
import { maskEmail, maskPhone } from '../lib/mask';
import { DAY, HOUR, MINUTE } from '../lib/time';
import type { SessionRow, UserRow } from '../infra/store/schema';
import { UniqueViolation } from '../infra/store/types';
import { audit } from './audit';
import { nowIso, type Actor, type Ctx } from './context';

const ACCESS_TTL_S = 15 * 60;
const REFRESH_TTL_MS = 30 * DAY;
const OTP_TTL_MS = 10 * MINUTE;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_PER_HOUR = 5;
const ROTATION_GRACE_MS = 30_000;
const ISSUER = 'bottega-tech-api';
const AUDIENCE = 'bottega-tech-app';

const key = (ctx: Ctx) => new TextEncoder().encode(ctx.config.jwtSecret);

/* ------------------------------------------------------------------ */
/* Token e sessioni                                                    */
/* ------------------------------------------------------------------ */

async function issueTokens(ctx: Ctx, user: UserRow, session: SessionRow, refreshSecret: string): Promise<AuthResultDTO> {
  const now = Math.floor(ctx.clock.now().getTime() / 1000);
  const accessToken = await new SignJWT({ sid: session.id })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + ACCESS_TTL_S)
    .sign(key(ctx));
  return {
    accessToken,
    refreshToken: `${session.id}.${refreshSecret}`,
    expiresIn: ACCESS_TTL_S,
    user: await meDTO(ctx, user),
  };
}

/* Sessioni firmate (solo demo in memoria, vedi Config.statelessSessions). */
const stateless = (ctx: Ctx) => ctx.config.DEMO_MODE && ctx.config.statelessSessions;
const STATELESS_SEP = '~';

function refreshSecretFor(ctx: Ctx, sessionId: string, userId: string): string {
  if (!stateless(ctx)) return randomToken(32);
  const nonce = randomToken(16);
  return [userId, nonce, hmacHex(ctx.config.jwtSecret, `refresh:${sessionId}:${userId}:${nonce}`)].join(STATELESS_SEP);
}

/** Utente del refresh token firmato, se la firma è valida. */
function signedRefreshUser(ctx: Ctx, sessionId: string, secret: string): string | null {
  if (!stateless(ctx)) return null;
  const [userId, nonce, mac] = secret.split(STATELESS_SEP);
  if (!userId || !nonce || !mac) return null;
  return safeEqual(mac, hmacHex(ctx.config.jwtSecret, `refresh:${sessionId}:${userId}:${nonce}`)) ? userId : null;
}

/** Ricrea su questa istanza una sessione nata su un'altra. */
async function adoptSession(ctx: Ctx, sessionId: string, userId: string, refreshHash: string): Promise<SessionRow | null> {
  const user = await ctx.store.table('users').get(userId);
  if (!user || user.deleted_at) return null;
  const now = ctx.clock.now();
  const sessions = ctx.store.table('sessions');
  const existing = await sessions.get(sessionId);
  if (existing) return existing.user_id === userId ? sessions.update(sessionId, { refresh_hash: refreshHash }) : null;
  return sessions.insert({
    id: sessionId,
    user_id: userId,
    refresh_hash: refreshHash,
    prev_refresh_hash: null,
    rotated_at: null,
    device_name: 'Sessione demo',
    platform: 'web',
    created_at: now.toISOString(),
    last_used_at: now.toISOString(),
    expires_at: new Date(now.getTime() + REFRESH_TTL_MS).toISOString(),
    revoked_at: null,
    revoked_reason: null,
  });
}

async function createSession(ctx: Ctx, user: UserRow, device: DeviceInfo): Promise<AuthResultDTO> {
  const now = ctx.clock.now();
  const sessionId = uuid();
  const secret = refreshSecretFor(ctx, sessionId, user.id);
  const session = await ctx.store.table('sessions').insert({
    id: sessionId,
    user_id: user.id,
    refresh_hash: sha256(secret),
    prev_refresh_hash: null,
    rotated_at: null,
    device_name: device.name,
    platform: device.platform,
    created_at: now.toISOString(),
    last_used_at: now.toISOString(),
    expires_at: new Date(now.getTime() + REFRESH_TTL_MS).toISOString(),
    revoked_at: null,
    revoked_reason: null,
  });
  await audit(ctx, { actorKind: 'user', actorId: user.id, action: 'auth.session_created', entity: 'session', entityId: session.id, meta: { platform: device.platform } });
  return issueTokens(ctx, user, session, secret);
}

/** Verifica l'access token e che la sessione sia ancora valida (logout immediato ovunque). */
export async function authenticate(ctx: Ctx, token: string): Promise<Actor> {
  let sub: string | undefined;
  let sid: unknown;
  try {
    const { payload } = await jwtVerify(token, key(ctx), { issuer: ISSUER, audience: AUDIENCE, currentDate: ctx.clock.now() });
    sub = payload.sub;
    sid = payload.sid;
  } catch {
    throw Unauthorized('Sessione scaduta');
  }
  if (!sub || typeof sid !== 'string') throw Unauthorized('Sessione scaduta');
  let session = await ctx.store.table('sessions').get(sid);
  // Token valido ma sessione creata su un'altra istanza della demo.
  if (!session && stateless(ctx)) session = await adoptSession(ctx, sid, sub, sha256(randomToken(16)));
  if (!session || session.revoked_at || session.user_id !== sub || new Date(session.expires_at) < ctx.clock.now()) {
    throw Unauthorized('Sessione terminata');
  }
  return { userId: sub, sessionId: sid };
}

export async function refresh(ctx: Ctx, refreshToken: string): Promise<AuthResultDTO> {
  const [sessionId, secret] = refreshToken.split('.');
  if (!sessionId || !secret) throw Unauthorized('Sessione scaduta');
  const sessions = ctx.store.table('sessions');
  let session = await sessions.get(sessionId);
  const now = ctx.clock.now();
  const hash = sha256(secret);
  // Demo su più istanze: un refresh token firmato vale anche dove la sessione non c'è o è rimasta indietro.
  const signedUser = signedRefreshUser(ctx, sessionId, secret);
  if (signedUser && (!session || (!session.revoked_at && !safeEqual(hash, session.refresh_hash)))) {
    session = await adoptSession(ctx, sessionId, signedUser, hash);
  }
  if (!session || session.revoked_at || new Date(session.expires_at) < now) throw Unauthorized('Sessione scaduta');
  if (!safeEqual(hash, session.refresh_hash)) {
    if (session.prev_refresh_hash && safeEqual(hash, session.prev_refresh_hash)) {
      const rotatedAt = session.rotated_at ? new Date(session.rotated_at).getTime() : 0;
      if (now.getTime() - rotatedAt > ROTATION_GRACE_MS) {
        // Riuso di un token già ruotato: possibile furto. Chiudiamo la sessione.
        await revokeSession(ctx, session, 'refresh_reuse');
        await audit(ctx, { actorKind: 'system', action: 'auth.refresh_reuse_detected', entity: 'session', entityId: session.id });
      }
    }
    throw Unauthorized('Sessione scaduta');
  }
  const user = await activeUser(ctx, session.user_id);
  const nextSecret = refreshSecretFor(ctx, session.id, user.id);
  const updated = await sessions.update(session.id, {
    prev_refresh_hash: session.refresh_hash,
    refresh_hash: sha256(nextSecret),
    rotated_at: now.toISOString(),
    last_used_at: now.toISOString(),
    expires_at: new Date(now.getTime() + REFRESH_TTL_MS).toISOString(),
  });
  return issueTokens(ctx, user, updated, nextSecret);
}

async function revokeSession(ctx: Ctx, session: SessionRow, reason: string): Promise<void> {
  const at = nowIso(ctx);
  await ctx.store.table('sessions').update(session.id, { revoked_at: at, revoked_reason: reason });
  const tokens = await ctx.store.table('push_tokens').findMany({ session_id: session.id, revoked_at: null });
  for (const t of tokens) await ctx.store.table('push_tokens').update(t.id, { revoked_at: at });
}

export async function logout(ctx: Ctx, actor: Actor): Promise<void> {
  const session = await ctx.store.table('sessions').get(actor.sessionId);
  if (session && !session.revoked_at) await revokeSession(ctx, session, 'logout');
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'auth.logout', entity: 'session', entityId: actor.sessionId });
}

/** Logout da tutti i dispositivi: revoca sessioni e token push. */
export async function logoutAll(ctx: Ctx, userId: string, reason = 'logout_all'): Promise<number> {
  const sessions = await ctx.store.table('sessions').findMany({ user_id: userId, revoked_at: null });
  for (const s of sessions) await revokeSession(ctx, s, reason);
  const at = nowIso(ctx);
  for (const t of await ctx.store.table('push_tokens').findMany({ user_id: userId, revoked_at: null })) {
    await ctx.store.table('push_tokens').update(t.id, { revoked_at: at });
  }
  await audit(ctx, { actorKind: 'user', actorId: userId, action: 'auth.logout_all', meta: { sessions: sessions.length, reason } });
  return sessions.length;
}

export async function listSessions(ctx: Ctx, actor: Actor): Promise<SessionDTO[]> {
  const now = ctx.clock.now();
  const rows = await ctx.store.table('sessions').findMany({ user_id: actor.userId, revoked_at: null }, { orderBy: 'last_used_at', desc: true });
  return rows
    .filter((s) => new Date(s.expires_at) > now)
    .map((s) => ({
      id: s.id,
      deviceName: s.device_name,
      platform: s.platform,
      createdAt: s.created_at,
      lastUsedAt: s.last_used_at,
      current: s.id === actor.sessionId,
    }));
}

export async function revokeOtherSession(ctx: Ctx, actor: Actor, sessionId: string): Promise<void> {
  const s = await ctx.store.table('sessions').get(sessionId);
  if (!s || s.user_id !== actor.userId) throw NotFound('Sessione non trovata');
  if (!s.revoked_at) await revokeSession(ctx, s, 'revoked_by_user');
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'auth.session_revoked', entity: 'session', entityId: sessionId });
}

/* ------------------------------------------------------------------ */
/* Utenti                                                              */
/* ------------------------------------------------------------------ */

export async function activeUser(ctx: Ctx, userId: string): Promise<UserRow> {
  const user = await ctx.store.table('users').get(userId);
  if (!user || user.deleted_at) throw Unauthorized('Account non disponibile');
  return user;
}

export async function meDTO(ctx: Ctx, user: UserRow): Promise<MeDTO> {
  const identities = await ctx.store.table('auth_identities').findMany({ user_id: user.id });
  return {
    id: user.id,
    email: user.email ?? '',
    fullName: user.full_name,
    phone: user.phone,
    phoneVerified: !!user.phone_verified_at,
    seniorMode: user.senior_mode,
    hasPassword: !!user.password_hash,
    identities: identities.map((i) => i.provider),
    createdAt: user.created_at,
  };
}

async function createUser(
  ctx: Ctx,
  data: { email: string | null; fullName: string; passwordHash: string | null; emailVerified: boolean; termsVersion: string | null },
  consents: { marketing: boolean; aiProcessing: boolean },
): Promise<UserRow> {
  const now = nowIso(ctx);
  let user: UserRow;
  try {
    user = await ctx.store.table('users').insert({
      id: uuid(),
      email: data.email,
      phone: null,
      phone_verified_at: null,
      email_verified_at: data.emailVerified ? now : null,
      password_hash: data.passwordHash,
      full_name: data.fullName,
      senior_mode: false,
      terms_version: data.termsVersion,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
  } catch (err) {
    if (err instanceof UniqueViolation) throw Conflict('Esiste già un account con questa email. Prova ad accedere.');
    throw err;
  }
  const granted: Record<(typeof CONSENT_KINDS)[number], boolean> = {
    service_notifications: true,
    marketing: consents.marketing,
    ai_processing: consents.aiProcessing,
    remote_assistance: false,
  };
  for (const kind of CONSENT_KINDS) {
    await ctx.store.table('consents').insert({
      id: uuid(),
      user_id: user.id,
      kind,
      granted: granted[kind],
      policy_version: ctx.config.TERMS_VERSION,
      source: 'signup',
      created_at: now,
    });
  }
  await audit(ctx, { actorKind: 'user', actorId: user.id, action: 'auth.registered' });
  return user;
}

export async function register(ctx: Ctx, input: RegisterInput): Promise<AuthResultDTO> {
  if (input.acceptedTermsVersion !== ctx.config.TERMS_VERSION) {
    throw Validation('I termini sono stati aggiornati: rileggili e accettali di nuovo', { termsVersion: ctx.config.TERMS_VERSION });
  }
  const passwordHash = await hashPassword(input.password, ctx.config.SCRYPT_COST);
  const user = await createUser(
    ctx,
    { email: input.email, fullName: input.fullName, passwordHash, emailVerified: false, termsVersion: input.acceptedTermsVersion },
    input.consents,
  );
  return createSession(ctx, user, input.device);
}

// Hash fittizio per rendere uniformi i tempi di risposta quando l'utente non esiste.
let dummyHash: Promise<string> | null = null;

export async function login(ctx: Ctx, input: LoginInput): Promise<AuthResultDTO> {
  const user = await ctx.store.table('users').findOne({ email: input.email, deleted_at: null });
  if (!user || !user.password_hash) {
    dummyHash ??= hashPassword('bottega-dummy-password', ctx.config.SCRYPT_COST);
    await verifyPassword(input.password, await dummyHash);
    await audit(ctx, { actorKind: 'system', action: 'auth.login_failed' });
    throw Unauthorized('Email o password non corretti');
  }
  if (!(await verifyPassword(input.password, user.password_hash))) {
    await audit(ctx, { actorKind: 'user', actorId: user.id, action: 'auth.login_failed' });
    throw Unauthorized('Email o password non corretti');
  }
  return createSession(ctx, user, input.device);
}

/* ------------------------------------------------------------------ */
/* OTP                                                                 */
/* ------------------------------------------------------------------ */

const otpHash = (ctx: Ctx, challengeId: string, code: string) => hmacHex(ctx.config.otpPepper, `${challengeId}:${code}`);
const destHash = (ctx: Ctx, destination: string) => hmacHex(ctx.config.otpPepper, `dest:${destination}`);

/**
 * Crea un codice OTP. La risposta è identica che l'utente esista o no, per non
 * rivelare quali email o numeri sono registrati.
 */
export async function requestOtp(ctx: Ctx, input: OtpRequestInput, actor?: Actor): Promise<OtpChallengeDTO> {
  const purpose = input.purpose ?? 'login';
  let destination: string;
  if (input.channel === 'email') {
    const parsed = EmailSchema.safeParse(input.destination);
    if (!parsed.success) throw Validation('Email non valida');
    destination = parsed.data;
  } else {
    const parsed = PhoneSchema.safeParse(input.destination);
    if (!parsed.success) throw Validation('Numero di telefono non valido');
    destination = parsed.data;
  }

  let userId: string | null = null;
  let deliver = true;
  if (purpose === 'login') {
    const user =
      input.channel === 'email'
        ? await ctx.store.table('users').findOne({ email: destination, deleted_at: null })
        : await ctx.store.table('users').findOne({ phone: destination, deleted_at: null });
    userId = user?.id ?? null;
    // Via SMS si accede solo con un numero già verificato; via email si può anche creare l'account.
    if (input.channel === 'sms' && (!user || !user.phone_verified_at)) deliver = false;
  } else {
    if (!actor) throw Unauthorized();
    const user = await activeUser(ctx, actor.userId);
    userId = user.id;
    if (purpose === 'verify_phone' && input.channel !== 'sms') throw BadRequest('La verifica del telefono avviene via SMS');
    if (purpose === 'reauth' && input.channel === 'email' && user.email !== destination) throw BadRequest('Usa l’email del tuo account');
    if (purpose === 'reauth' && input.channel === 'sms' && user.phone !== destination) throw BadRequest('Usa il numero verificato del tuo account');
  }

  const dh = destHash(ctx, destination);
  const since = new Date(ctx.clock.now().getTime() - HOUR).toISOString();
  const recent = await ctx.store.table('otp_challenges').count({ destination_hash: dh, created_at: { gte: since } });
  if (recent >= OTP_MAX_PER_HOUR) throw RateLimited('Hai richiesto troppi codici. Riprova tra un’ora.');

  const id = uuid();
  const code = numericCode(6);
  const expiresAt = new Date(ctx.clock.now().getTime() + OTP_TTL_MS).toISOString();
  await ctx.store.table('otp_challenges').insert({
    id,
    channel: input.channel,
    purpose,
    destination_hash: dh,
    destination_enc: ctx.cipher.encrypt(destination),
    user_id: userId,
    code_hash: otpHash(ctx, id, code),
    attempts: 0,
    expires_at: expiresAt,
    consumed_at: null,
    created_at: nowIso(ctx),
  });
  if (deliver) await ctx.otp.send({ channel: input.channel, destination, code, purpose });
  return {
    challengeId: id,
    expiresAt,
    destinationMasked: input.channel === 'email' ? maskEmail(destination) : maskPhone(destination),
    ...(ctx.config.DEMO_MODE && deliver ? { demoCode: code } : {}),
  };
}

/** Consuma un codice OTP; restituisce la sfida se valida. */
export async function consumeOtp(ctx: Ctx, challengeId: string, code: string, purpose: string) {
  const t = ctx.store.table('otp_challenges');
  const ch = await t.get(challengeId);
  const invalid = () => Unauthorized('Codice non valido o scaduto');
  if (!ch || ch.purpose !== purpose || ch.consumed_at || new Date(ch.expires_at) < ctx.clock.now()) throw invalid();
  if (ch.attempts >= OTP_MAX_ATTEMPTS) throw RateLimited('Troppi tentativi: richiedi un nuovo codice');
  if (!safeEqual(otpHash(ctx, ch.id, code), ch.code_hash)) {
    await t.update(ch.id, { attempts: ch.attempts + 1 });
    throw invalid();
  }
  return t.update(ch.id, { consumed_at: nowIso(ctx), attempts: ch.attempts + 1 });
}

export async function verifyOtpLogin(ctx: Ctx, input: OtpVerifyInput): Promise<AuthResultDTO> {
  if (!input.device) throw Validation('Dispositivo mancante');
  const ch = await consumeOtp(ctx, input.challengeId, input.code, 'login');
  const destination = ctx.cipher.decrypt(ch.destination_enc);
  let user = ch.user_id ? await ctx.store.table('users').get(ch.user_id) : null;
  if (user?.deleted_at) user = null;
  if (!user) {
    if (ch.channel !== 'email') throw Unauthorized('Codice non valido o scaduto');
    user = await createUser(
      ctx,
      { email: destination, fullName: destination.split('@')[0] ?? 'Cliente', passwordHash: null, emailVerified: true, termsVersion: ctx.config.TERMS_VERSION },
      { marketing: false, aiProcessing: false },
    );
  } else if (ch.channel === 'email' && !user.email_verified_at) {
    user = await ctx.store.table('users').update(user.id, { email_verified_at: nowIso(ctx) });
  }
  return createSession(ctx, user, input.device);
}

export async function startPhoneVerification(ctx: Ctx, actor: Actor, phone: string): Promise<OtpChallengeDTO> {
  const taken = await ctx.store.table('users').findOne({ phone, deleted_at: null });
  if (taken && taken.id !== actor.userId && taken.phone_verified_at) {
    throw Conflict('Questo numero è già associato a un altro account');
  }
  return requestOtp(ctx, { channel: 'sms', destination: phone, purpose: 'verify_phone' }, actor);
}

export async function completePhoneVerification(ctx: Ctx, actor: Actor, challengeId: string, code: string): Promise<MeDTO> {
  const ch = await consumeOtp(ctx, challengeId, code, 'verify_phone');
  if (ch.user_id !== actor.userId) throw Unauthorized('Codice non valido o scaduto');
  const phone = ctx.cipher.decrypt(ch.destination_enc);
  const user = await ctx.store.table('users').update(actor.userId, { phone, phone_verified_at: nowIso(ctx), updated_at: nowIso(ctx) });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'profile.phone_verified' });
  return meDTO(ctx, user);
}

/* ------------------------------------------------------------------ */
/* Apple / Google                                                      */
/* ------------------------------------------------------------------ */

export async function oauthLogin(ctx: Ctx, input: OAuthInput): Promise<AuthResultDTO> {
  const identity = await ctx.identity.verify(input.provider, input.idToken);
  if (input.nonce && identity.nonce && identity.nonce !== sha256(input.nonce) && identity.nonce !== input.nonce) {
    throw Unauthorized('Accesso non riuscito: token non valido');
  }
  const ids = ctx.store.table('auth_identities');
  const linked = await ids.findOne({ provider: input.provider, subject: identity.subject });
  let user: UserRow | null = null;
  if (linked) {
    user = await ctx.store.table('users').get(linked.user_id);
    if (user?.deleted_at) user = null;
  }
  if (!user && identity.email && identity.emailVerified) {
    user = await ctx.store.table('users').findOne({ email: identity.email, deleted_at: null });
  }
  if (!user) {
    user = await createUser(
      ctx,
      {
        email: identity.email,
        fullName: input.fullName || identity.email?.split('@')[0] || 'Cliente',
        passwordHash: null,
        emailVerified: identity.emailVerified,
        termsVersion: ctx.config.TERMS_VERSION,
      },
      { marketing: false, aiProcessing: false },
    );
  }
  if (!linked || linked.user_id !== user.id) {
    if (linked) await ids.delete(linked.id);
    await ids.insert({ id: uuid(), user_id: user.id, provider: input.provider, subject: identity.subject, email: identity.email, created_at: nowIso(ctx) });
  }
  return createSession(ctx, user, input.device);
}

/** Conferma dell'identità per operazioni irreversibili (password o OTP). */
export async function reauthenticate(
  ctx: Ctx,
  actor: Actor,
  proof: { password?: string; otpChallengeId?: string; otpCode?: string },
): Promise<void> {
  const user = await activeUser(ctx, actor.userId);
  if (proof.password) {
    if (!user.password_hash || !(await verifyPassword(proof.password, user.password_hash))) throw Unauthorized('Password non corretta');
    return;
  }
  if (proof.otpChallengeId && proof.otpCode) {
    const ch = await consumeOtp(ctx, proof.otpChallengeId, proof.otpCode, 'reauth');
    if (ch.user_id !== user.id) throw Unauthorized('Codice non valido o scaduto');
    return;
  }
  throw Unauthorized('Conferma la tua identità');
}
