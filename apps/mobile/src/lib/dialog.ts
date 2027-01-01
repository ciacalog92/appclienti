import { Alert, Platform } from 'react-native';

export interface DialogRequest {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  /** Senza "Annulla": è solo un avviso. */
  alertOnly?: boolean;
  resolve: (ok: boolean) => void;
}

/**
 * Sul web usiamo un dialogo disegnato dall'app (DialogHost) invece di
 * window.confirm: su iPhone il dialogo del browser può non comparire, e allora
 * azioni come "Esci" sembrano non fare nulla.
 */
let host: ((r: DialogRequest) => void) | null = null;
export function setDialogHost(fn: ((r: DialogRequest) => void) | null) {
  host = fn;
}

/** Conferma con dialogo nativo (sul web, quello dell'app). */
export function confirm(title: string, message: string, confirmLabel: string, destructive = false): Promise<boolean> {
  if (Platform.OS === 'web') {
    if (host) return new Promise((resolve) => host!({ title, message, confirmLabel, destructive, resolve }));
    return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  }
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
}

export function notify(title: string, message: string): void {
  if (Platform.OS === 'web') {
    if (host) host({ title, message, confirmLabel: 'OK', alertOnly: true, resolve: () => {} });
    else window.alert(`${title}\n\n${message}`);
  } else Alert.alert(title, message);
}
