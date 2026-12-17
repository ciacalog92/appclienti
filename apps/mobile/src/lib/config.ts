import Constants from 'expo-constants';

interface Extra {
  apiUrl?: string;
  googleClientIds?: { ios?: string; android?: string; web?: string };
  eas?: { projectId?: string };
}

const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

/** Indirizzo dell'API. In sviluppo: EXPO_PUBLIC_API_URL o `extra.apiUrl` in app.json. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? extra.apiUrl ?? 'http://localhost:4000').replace(/\/$/, '');

/** Necessario per ottenere il token push di Expo (si crea con `eas init`). */
export const EAS_PROJECT_ID = extra.eas?.projectId ?? null;

export const GOOGLE_CLIENT_IDS = extra.googleClientIds ?? {};

export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';
