import Constants from 'expo-constants';

interface Extra {
  apiUrl?: string;
  googleClientIds?: { ios?: string; android?: string; web?: string };
  eas?: { projectId?: string };
}

const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

/** Indirizzo dell'API. In sviluppo: EXPO_PUBLIC_API_URL o `extra.apiUrl` in app.json. */
const configured = process.env.EXPO_PUBLIC_API_URL ?? extra.apiUrl ?? 'http://localhost:4000';
// "same-origin": anteprima web servita dallo stesso dominio dell'API.
export const API_URL = (configured === 'same-origin' && typeof window !== 'undefined' ? window.location.origin : configured).replace(/\/$/, '');

/** Necessario per ottenere il token push di Expo (si crea con `eas init`). */
export const EAS_PROJECT_ID = extra.eas?.projectId ?? null;

export const GOOGLE_CLIENT_IDS = extra.googleClientIds ?? {};

export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';
