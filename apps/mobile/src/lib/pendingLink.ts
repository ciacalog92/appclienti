import { Platform } from 'react-native';

/**
 * Il QR stampato sulla ricevuta apre `/collega?c=CODICE`. Se il cliente non
 * ha ancora effettuato l'accesso, il codice viene ricordato in questo browser
 * e proposto subito dopo l'accesso.
 */
const KEY = 'bt_collega';

function storage(): Storage | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Da chiamare all'avvio: salva il codice presente nell'indirizzo aperto. */
export function rememberLinkFromUrl() {
  const s = storage();
  if (!s) return;
  const url = new URL(window.location.href);
  const code = url.pathname.replace(/\/+$/, '') === '/collega' ? url.searchParams.get('c') : null;
  if (code && /^[A-Za-z0-9-]{8,12}$/.test(code)) s.setItem(KEY, code);
}

export function takePendingLink(): string | null {
  const s = storage();
  const code = s?.getItem(KEY) ?? null;
  if (code) s!.removeItem(KEY);
  // Già sulla schermata di collegamento (aperta dal QR con l'accesso fatto).
  if (window.location.pathname.startsWith('/collega')) return null;
  return code;
}

export function clearPendingLink() {
  storage()?.removeItem(KEY);
}
