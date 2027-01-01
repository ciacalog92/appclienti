import { hmacHex, safeEqual } from './crypto';

/**
 * Firma HMAC-SHA256 delle chiamate tra API e gestionale (in entrambe le direzioni).
 * Stringa firmata: `${timestamp}.${METHOD}.${path}.${body}`; finestra ±5 minuti.
 */
export const SIGNATURE_HEADER = 'x-bt-signature';
export const TIMESTAMP_HEADER = 'x-bt-timestamp';
export const MAX_SKEW_MS = 5 * 60_000;

export function sign(secret: string, timestamp: string, method: string, path: string, body: string): string {
  return hmacHex(secret, `${timestamp}.${method.toUpperCase()}.${path}.${body}`);
}

export function verifySignature(opts: {
  secret: string;
  timestamp: string | undefined;
  signature: string | undefined;
  method: string;
  path: string;
  body: string;
  now: Date;
}): boolean {
  const { secret, timestamp, signature, method, path, body, now } = opts;
  if (!timestamp || !signature || !/^\d{10,13}$/.test(timestamp)) return false;
  const tsMs = timestamp.length === 13 ? Number(timestamp) : Number(timestamp) * 1000;
  if (Math.abs(now.getTime() - tsMs) > MAX_SKEW_MS) return false;
  return safeEqual(sign(secret, timestamp, method, path, body), signature);
}
