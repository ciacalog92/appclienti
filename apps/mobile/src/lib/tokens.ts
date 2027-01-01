import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Token di sessione. Su iOS/Android stanno nel portachiavi (Keychain/Keystore)
 * e non finiscono nei backup. Sul web, usato solo per l'anteprima, restano in
 * sessionStorage e spariscono alla chiusura della scheda.
 */

const KEY = 'bt.session';

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  /** Epoch ms oltre il quale il token di accesso va rinnovato. */
  accessExpiresAt: number;
}

let memory: StoredSession | null | undefined;

const web = Platform.OS === 'web';

function webStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

export async function loadSession(): Promise<StoredSession | null> {
  if (memory !== undefined) return memory;
  let raw: string | null = null;
  if (web) raw = webStorage()?.getItem(KEY) ?? null;
  else raw = await SecureStore.getItemAsync(KEY);
  try {
    memory = raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    memory = null;
  }
  return memory;
}

export async function saveSession(s: StoredSession): Promise<void> {
  memory = s;
  const raw = JSON.stringify(s);
  if (web) webStorage()?.setItem(KEY, raw);
  else await SecureStore.setItemAsync(KEY, raw, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
}

export async function clearSession(): Promise<void> {
  memory = null;
  if (web) webStorage()?.removeItem(KEY);
  else await SecureStore.deleteItemAsync(KEY);
}

/** Preferenze locali non sensibili (es. testo grande prima dell'accesso). */
export async function loadPref(key: string): Promise<string | null> {
  if (web) return webStorage()?.getItem(`bt.pref.${key}`) ?? null;
  return SecureStore.getItemAsync(`bt.pref.${key}`);
}

export async function savePref(key: string, value: string): Promise<void> {
  if (web) webStorage()?.setItem(`bt.pref.${key}`, value);
  else await SecureStore.setItemAsync(`bt.pref.${key}`, value);
}
