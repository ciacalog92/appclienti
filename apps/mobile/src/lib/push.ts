import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { NOTIFICATION_CATEGORIES, NOTIFICATION_CATEGORY_LABELS, parseDeepLink, type NotificationCategory } from '@bottega/shared';
import { del, post } from './api';
import { EAS_PROJECT_ID } from './config';
import { apiPlatform } from './device';
import { loadPref, savePref } from './tokens';

/**
 * Notifiche push reali con Expo (APNs su iPhone, FCM su Android).
 *
 * - Il permesso si chiede nel momento in cui serve (dopo l'accesso, con una
 *   scheda che spiega perché), mai all'avvio.
 * - Il token si registra sull'API e si revoca all'uscita.
 * - Il testo arriva già ripulito dal server: nessun seriale, IMEI o codice.
 * - Al tocco si apre solo un percorso in elenco (`parseDeepLink`).
 */

const TOKEN_PREF = 'pushToken';

export type PushSetupResult =
  | { ok: true; token: string }
  | { ok: false; reason: 'simulator' | 'denied' | 'not_configured' | 'web' | 'error'; message: string };

/** Canali Android: uno per categoria, così il cliente può silenziarli singolarmente. */
async function ensureAndroidChannels() {
  if (Platform.OS !== 'android') return;
  const important: NotificationCategory[] = ['repairs', 'bookings', 'payments', 'requests'];
  for (const id of NOTIFICATION_CATEGORIES) {
    await Notifications.setNotificationChannelAsync(id, {
      name: NOTIFICATION_CATEGORY_LABELS[id],
      importance: important.includes(id) ? Notifications.AndroidImportance.HIGH : Notifications.AndroidImportance.DEFAULT,
      lightColor: '#C9A24B',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
}

export async function pushPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined' | 'unsupported'> {
  if (Platform.OS === 'web') return 'unsupported';
  const p = await Notifications.getPermissionsAsync();
  return p.status;
}

/** Chiede il permesso (se serve), ottiene il token Expo e lo registra sull'API. */
export async function setupPush(askIfNeeded: boolean): Promise<PushSetupResult> {
  if (Platform.OS === 'web') return { ok: false, reason: 'web', message: 'Le notifiche push sono disponibili nell’app per iPhone e Android.' };
  if (!Device.isDevice)
    return { ok: false, reason: 'simulator', message: 'Le notifiche push funzionano su un dispositivo reale, non sul simulatore.' };
  if (!EAS_PROJECT_ID)
    return { ok: false, reason: 'not_configured', message: 'Notifiche non ancora configurate per questa versione dell’app.' };
  try {
    await ensureAndroidChannels();
    let perm = await Notifications.getPermissionsAsync();
    if (perm.status !== 'granted' && askIfNeeded && perm.canAskAgain) {
      perm = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
    }
    if (perm.status !== 'granted') {
      return { ok: false, reason: 'denied', message: 'Notifiche disattivate. Puoi attivarle dalle Impostazioni del telefono.' };
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
    await post('/push-tokens', { token, platform: apiPlatform });
    await savePref(TOKEN_PREF, token);
    return { ok: true, token };
  } catch {
    return { ok: false, reason: 'error', message: 'Non è stato possibile attivare le notifiche. Riprova più tardi.' };
  }
}

/** All'uscita: il server smette di inviare push a questo telefono. */
export async function unregisterPushToken(): Promise<void> {
  const token = await loadPref(TOKEN_PREF);
  if (!token) return;
  await del('/push-tokens', { token });
  await savePref(TOKEN_PREF, '');
}

/** Estrae dal payload della notifica un percorso interno sicuro, oppure null. */
export function pathFromNotification(n: Notifications.Notification): { path: string | null; notificationId: string | null } {
  const data = (n.request.content.data ?? {}) as Record<string, unknown>;
  return {
    path: parseDeepLink(data.deepLink),
    notificationId: typeof data.notificationId === 'string' ? data.notificationId : null,
  };
}

export function configureForegroundPresentation() {
  if (Platform.OS === 'web') return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      // Su Android senza suono il banner non compare.
      shouldPlaySound: Platform.OS === 'android',
      shouldSetBadge: true,
    }),
  });
}
