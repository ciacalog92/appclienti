import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';
import { NOTIFICATION_CATEGORY_LABELS, formatRelative, parseDeepLink, type NotificationDTO } from '@bottega/shared';
import { post } from '../../lib/api';
import { keys, useNotifications } from '../../lib/data';
import { palette, space } from '../../theme/tokens';
import { Button, Empty, ErrorNote, Group, ListRow, Loading, Screen } from '../../ui';

/** Centro notifiche: ogni push inviata esiste anche qui. */
export default function Notifiche() {
  const qc = useQueryClient();
  const q = useNotifications();
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const unread = items.some((n) => !n.readAt);

  const readAll = useMutation({
    mutationFn: () => post('/notifications/read-all'),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.notifications }),
  });

  const open = (n: NotificationDTO) => {
    if (!n.readAt) post(`/notifications/${n.id}/read`).then(() => qc.invalidateQueries({ queryKey: keys.notifications }), () => {});
    const path = parseDeepLink(n.deepLink);
    if (path) router.push(path);
  };

  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {unread ? <Button label="Segna tutte come lette" variant="quiet" full={false} busy={readAll.isPending} onPress={() => readAll.mutate()} /> : null}
      {q.isPending ? <Loading /> : null}
      {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : null}
      {q.data && !items.length ? <Empty text="Nessuna notifica. Ti scriviamo qui quando cambia qualcosa su prenotazioni, riparazioni o pagamenti." /> : null}
      <View>
        <Group>
          {items.map((n, i) => (
            <ListRow
              key={n.id}
              title={n.title}
              subtitle={n.body}
              meta={`${NOTIFICATION_CATEGORY_LABELS[n.category]}, ${formatRelative(n.createdAt)}${n.readAt ? '' : ', da leggere'}`}
              left={<View accessible={false} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: n.readAt ? 'transparent' : palette.oro }} />}
              onPress={() => open(n)}
              last={i === items.length - 1}
            />
          ))}
        </Group>
      </View>
      {q.hasNextPage ? <Button label="Mostra le precedenti" variant="secondary" busy={q.isFetchingNextPage} onPress={() => q.fetchNextPage()} /> : null}
      <View style={{ height: space.s }} />
    </Screen>
  );
}
