/**
 * Percorsi interni dell'app e deep link.
 * Il server costruisce i link delle notifiche con `routes`; l'app accetta solo
 * percorsi che corrispondono a `ALLOWED_ROUTE_PATTERNS`, così una notifica
 * manipolata non può aprire schermate arbitrarie.
 */

export const APP_SCHEME = 'bottegatech';

const ID = '[A-Za-z0-9-]{1,64}';

export const routes = {
  home: () => '/',
  devices: () => '/dispositivi',
  device: (id: string) => `/dispositivi/${id}`,
  repairs: () => '/riparazioni',
  repair: (id: string) => `/riparazioni/${id}`,
  repairQuote: (id: string) => `/riparazioni/${id}/preventivo`,
  booking: (id: string) => `/prenotazioni/${id}`,
  newBooking: () => '/prenota',
  plans: () => '/piani',
  documents: () => '/documenti',
  notifications: () => '/notifiche',
  support: () => '/assistenza',
  ticket: (id: string) => `/assistenza/${id}`,
  privacy: () => '/impostazioni/privacy',
  diagnosis: () => '/diagnosi',
  orgs: () => '/gruppi',
  org: (id: string) => `/gruppi/${id}`,
  invite: (code: string) => `/invito/${code}`,
  diagnosisSession: (id: string) => `/diagnosi/${id}`,
} as const;

export const ALLOWED_ROUTE_PATTERNS: readonly RegExp[] = [
  /^\/$/,
  /^\/dispositivi$/,
  new RegExp(`^/dispositivi/${ID}$`),
  /^\/riparazioni$/,
  new RegExp(`^/riparazioni/${ID}$`),
  new RegExp(`^/riparazioni/${ID}/preventivo$`),
  new RegExp(`^/prenotazioni/${ID}$`),
  /^\/prenota$/,
  /^\/piani$/,
  /^\/documenti$/,
  /^\/notifiche$/,
  /^\/assistenza$/,
  new RegExp(`^/assistenza/${ID}$`),
  /^\/impostazioni\/privacy$/,
  /^\/diagnosi$/,
  /^\/gruppi$/,
  new RegExp(`^/gruppi/${ID}$`),
  /^\/invito\/[A-Z0-9]{4}-?[A-Z0-9]{4}$/,
  new RegExp(`^/diagnosi/${ID}$`),
];

export function isAllowedRoute(path: string): boolean {
  return ALLOWED_ROUTE_PATTERNS.some((re) => re.test(path));
}

/** Da percorso interno a deep link: `/riparazioni/abc` → `bottegatech://riparazioni/abc`. */
export function toDeepLink(path: string): string {
  if (!isAllowedRoute(path)) throw new Error(`Percorso non consentito: ${path}`);
  return `${APP_SCHEME}://${path.replace(/^\//, '')}`;
}

/**
 * Da deep link (o percorso) a percorso interno sicuro. Restituisce `null` se il
 * link non appartiene all'app o non è in elenco.
 */
export function parseDeepLink(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 300) return null;
  let path: string;
  if (input.startsWith(`${APP_SCHEME}://`)) {
    path = '/' + input.slice(APP_SCHEME.length + 3);
  } else if (input.startsWith('/')) {
    path = input;
  } else {
    return null;
  }
  path = path.split('?')[0]!.split('#')[0]!;
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return isAllowedRoute(path) ? path : null;
}
