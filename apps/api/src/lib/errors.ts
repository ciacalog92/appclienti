import type { ApiErrorDTO } from '@bottega/shared';

type Code = ApiErrorDTO['error']['code'];

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: Code,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const BadRequest = (message: string, details?: unknown) => new AppError(400, 'bad_request', message, details);
export const Validation = (message: string, details?: unknown) => new AppError(422, 'validation', message, details);
export const Unauthorized = (message = 'Accesso richiesto') => new AppError(401, 'unauthorized', message);
export const Forbidden = (message = 'Operazione non consentita') => new AppError(403, 'forbidden', message);
/** Usato anche per risorse di altri clienti: non riveliamo che esistono. */
export const NotFound = (message = 'Non trovato') => new AppError(404, 'not_found', message);
export const Conflict = (message: string, details?: unknown) => new AppError(409, 'conflict', message, details);
export const RateLimited = (message = 'Troppi tentativi, riprova tra qualche minuto') =>
  new AppError(429, 'rate_limited', message);
export const NotEnabled = (message: string) => new AppError(501, 'not_enabled', message);
