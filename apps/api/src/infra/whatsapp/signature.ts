import { createHmac } from 'node:crypto';
import { safeEqual } from '../../lib/crypto';

/** Firma `X-Hub-Signature-256` di Meta: `sha256=` + HMAC-SHA256 dei byte grezzi del corpo con l'app secret. */
export function verifyMetaSignature(appSecret: string, rawBody: Uint8Array | string, header: string | undefined): boolean {
  if (!header || !header.startsWith('sha256=')) return false;
  const given = header.slice('sha256='.length).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(given)) return false;
  return safeEqual(signMetaBody(appSecret, rawBody).slice(7), given);
}

export function signMetaBody(appSecret: string, rawBody: Uint8Array | string): string {
  return `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
}
