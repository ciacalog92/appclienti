import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import type { SignedLinkDTO } from '@bottega/shared';
import { errorMessage, post } from './api';
import { notify } from './dialog';

/**
 * Apre un documento (ricevuta, garanzia, fattura) con un link firmato che
 * scade dopo pochi minuti: il PDF non resta raggiungibile da chi non è il cliente.
 */
export async function openDocument(id: string): Promise<void> {
  try {
    const link = await post<SignedLinkDTO>(`/documents/${id}/link`);
    await openUrl(link.url);
  } catch (e) {
    notify('Documento non disponibile', errorMessage(e));
  }
}

export async function openUrl(url: string): Promise<void> {
  if (Platform.OS === 'web') {
    window.open(url, '_blank', 'noopener');
    return;
  }
  await WebBrowser.openBrowserAsync(url, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET });
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}
