import * as Device from 'expo-device';
import { Platform } from 'react-native';
import type { DeviceInfo, Platform as ApiPlatform } from '@bottega/shared';

export const apiPlatform: ApiPlatform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';

/** Nome mostrato in "Sessioni attive": modello, non il nome personale del telefono. */
export function deviceInfo(): DeviceInfo {
  const name = Device.modelName ?? (Platform.OS === 'web' ? 'Browser' : 'Dispositivo');
  return { name: name.slice(0, 80), platform: apiPlatform };
}
