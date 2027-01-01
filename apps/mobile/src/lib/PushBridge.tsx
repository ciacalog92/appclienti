import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { router, useRootNavigationState } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { routes } from '@bottega/shared';
import { post } from './api';
import { pathFromNotification, setupPush } from './push';

/**
 * Collega le notifiche all'app quando il cliente ha effettuato l'accesso:
 * - registra in silenzio il token se il permesso c'è già;
 * - a notifica ricevuta aggiorna i dati mostrati;
 * - al tocco apre la schermata giusta (solo percorsi consentiti) e la segna come letta.
 */
export function PushBridge({ enabled }: { enabled: boolean }) {
  const qc = useQueryClient();
  const handled = useRef(new Set<string>());
  // Si naviga solo quando il navigatore è montato (app aperta da una notifica).
  const ready = !!useRootNavigationState()?.key;

  useEffect(() => {
    if (!enabled || !ready || Platform.OS === 'web') return;
    setupPush(false).catch(() => {});

    const open = (response: Notifications.NotificationResponse) => {
      const id = response.notification.request.identifier;
      if (handled.current.has(id)) return;
      handled.current.add(id);
      const { path, notificationId } = pathFromNotification(response.notification);
      if (notificationId) post(`/notifications/${notificationId}/read`).catch(() => {});
      qc.invalidateQueries();
      router.push(path ?? routes.notifications());
    };

    const received = Notifications.addNotificationReceivedListener(() => {
      qc.invalidateQueries();
    });
    const tapped = Notifications.addNotificationResponseReceivedListener(open);
    // App aperta da una notifica mentre era chiusa.
    const last = Notifications.getLastNotificationResponse();
    if (last) {
      open(last);
      Notifications.clearLastNotificationResponse();
    }
    return () => {
      received.remove();
      tapped.remove();
    };
  }, [enabled, ready, qc]);

  return null;
}
