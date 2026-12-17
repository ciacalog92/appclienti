import { parseDeepLink } from '@bottega/shared';

/**
 * Ogni link esterno (notifica, browser, altra app) passa da qui: si aprono solo
 * i percorsi in elenco. Tutto il resto porta alla schermata iniziale.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return parseDeepLink(path.replace(/^(bottegatech:\/\/)\/+/, '$1')) ?? '/';
  } catch {
    return '/';
  }
}
