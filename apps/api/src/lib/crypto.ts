import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  scrypt as scryptCb,
  timingSafeEqual,
} from 'node:crypto';

let idSource: (() => string) | null = null;

export const uuid = (): string => (idSource ? idSource() : randomUUID());

/**
 * Esegue `fn` con identificativi deterministici (uuid v4 ricavati da `seed`).
 * Serve ai dati demo: ogni istanza del server che li carica ottiene gli stessi id.
 */
export async function withDeterministicIds<T>(seed: string, fn: () => Promise<T>): Promise<T> {
  if (idSource) throw new Error('withDeterministicIds non è rientrante');
  let n = 0;
  idSource = () => {
    const h = createHash('sha256').update(`${seed}:${n++}`).digest('hex');
    const variant = ((parseInt(h[16]!, 16) & 3) | 8).toString(16);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
  };
  try {
    return await fn();
  } finally {
    idSource = null;
  }
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function hmacHex(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Codice numerico a 6 cifre per OTP. */
export function numericCode(length = 6): string {
  let out = '';
  for (let i = 0; i < length; i++) out += String(randomInt(0, 10));
  return out;
}

/** Codice ritiro leggibile: niente 0/O/1/I per evitare errori al banco. */
export function pickupCode(length = 8): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[randomInt(0, alphabet.length)];
  return out;
}

/* ---------------- password (scrypt) ---------------- */

function scrypt(password: string, salt: Buffer, keylen: number, N: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password, salt, keylen, { N, r: 8, p: 1, maxmem: 256 * N * 8 + 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

export async function hashPassword(password: string, cost: number): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, 32, cost);
  return `scrypt$${cost}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, costStr, saltStr, keyStr] = stored.split('$');
  if (alg !== 'scrypt' || !costStr || !saltStr || !keyStr) return false;
  const expected = Buffer.from(keyStr, 'base64url');
  const key = await scrypt(password.normalize('NFKC'), Buffer.from(saltStr, 'base64url'), expected.length, Number(costStr));
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/* ---------------- cifratura a riposo (AES-256-GCM) ---------------- */

export interface Cipher {
  encrypt(plain: string): string;
  decrypt(payload: string): string;
}

export function createCipher(keyBase64: string): Cipher {
  const key = Buffer.from(keyBase64, 'base64');
  if (key.length !== 32) throw new Error('DATA_ENCRYPTION_KEY deve essere di 32 byte in base64');
  return {
    encrypt(plain) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
    },
    decrypt(payload) {
      const [v, ivS, tagS, encS] = payload.split('.');
      if (v !== 'v1' || !ivS || !tagS || encS === undefined) throw new Error('Formato cifrato non valido');
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivS, 'base64url'));
      decipher.setAuthTag(Buffer.from(tagS, 'base64url'));
      return Buffer.concat([decipher.update(Buffer.from(encS, 'base64url')), decipher.final()]).toString('utf8');
    },
  };
}
