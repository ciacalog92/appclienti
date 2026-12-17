import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { formatDate, formatDateTime, formatWeekday, formatTime, routes } from '@bottega/shared';
import { useHome, useUnreadCount } from '../../../lib/data';
import { pushPermissionStatus, setupPush } from '../../../lib/push';
import { useTheme } from '../../../theme/ThemeProvider';
import { palette, radius, space } from '../../../theme/tokens';
import { Button, ErrorNote, IconBell, Insegna, Loading, Pill, Screen, Section, Slip, Tessera, Txt } from '../../../ui';

export default function Home() {
  const home = useHome();
  const unread = useUnreadCount();
  const h = home.data;

  return (
    <Screen edges={['top']} onRefresh={() => Promise.all([home.refetch(), unread.refetch()])} refreshing={home.isRefetching}>
      <Insegna size="piccola" />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m }}>
        <Txt serif variant="h1" style={{ flex: 1 }}>
          {h ? `Ciao, ${h.firstName}` : 'Ciao'}
        </Txt>
        <Bell count={unread.data?.count ?? 0} />
      </View>

      {home.isPending ? <Loading /> : null}
      {home.error ? <ErrorNote error={home.error} onRetry={() => home.refetch()} /> : null}

      {h ? (
        <>
          <PushInvite />

          {h.activeRepair ? (
            <Section title="In laboratorio">
              <Pressable
                onPress={() => router.push(routes.repair(h.activeRepair!.id))}
                accessibilityRole="button"
                accessibilityLabel={`Riparazione ${h.activeRepair.code}, ${h.activeRepair.device.model}: ${h.activeRepair.statusLabel}. ${h.activeRepair.statusDescription}`}
                style={({ pressed }) => ({
                  gap: space.s,
                  padding: space.l,
                  borderRadius: radius.carta,
                  borderWidth: 1,
                  borderColor: h.activeRepair!.needsAction ? palette.sienaSulNero : palette.filetto,
                  backgroundColor: pressed ? palette.neroRialzato : 'transparent',
                })}
              >
                <Pill label={h.activeRepair.needsAction ? 'Serve una tua risposta' : h.activeRepair.statusLabel} kind={h.activeRepair.needsAction ? 'action' : 'neutral'} />
                <Txt variant="lead" weight="600">
                  {h.activeRepair.device.model}
                </Txt>
                <Txt tone="secondary">{h.activeRepair.statusDescription}</Txt>
                {h.activeRepair.estimatedReadyAt ? (
                  <Txt variant="small" tone="tertiary">
                    Pronta indicativamente {formatDateTime(h.activeRepair.estimatedReadyAt)}
                  </Txt>
                ) : null}
              </Pressable>
              {h.activeRepair.needsAction ? (
                <Button label="Rispondi al preventivo" onPress={() => router.push(routes.repairQuote(h.activeRepair!.id))} />
              ) : null}
            </Section>
          ) : null}

          {h.nextBooking ? (
            <Section title="Prossimo appuntamento">
              <Pressable onPress={() => router.push(routes.booking(h.nextBooking!.id))} accessibilityRole="button">
                <Slip style={{ gap: space.xs }}>
                  <Txt tone="ink" variant="lead" weight="600">
                    {capitalize(formatWeekday(h.nextBooking.startsAt))}, ore {formatTime(h.nextBooking.startsAt)}
                  </Txt>
                  <Txt tone="inkMuted">
                    {h.nextBooking.device.model}: {h.nextBooking.problemLabel.toLowerCase()}
                  </Txt>
                  <Txt tone="inkMuted">{h.nextBooking.location.address}</Txt>
                </Slip>
              </Pressable>
            </Section>
          ) : null}

          {h.primaryDevice ? (
            <Section title="Il tuo dispositivo">
              <Pressable onPress={() => router.push(routes.device(h.primaryDevice!.id))} accessibilityRole="button" accessibilityHint="Apre il passaporto del dispositivo">
                <Tessera device={h.primaryDevice} />
              </Pressable>
              {h.deviceCount > 1 ? (
                <Button label={`Tutti i dispositivi (${h.deviceCount})`} variant="quiet" full={false} onPress={() => router.push(routes.devices())} />
              ) : null}
            </Section>
          ) : (
            <Section title="Il tuo dispositivo">
              <Txt tone="secondary">Aggiungi il tuo iPhone, iPad o Mac per tenere insieme garanzie, batteria e riparazioni.</Txt>
              <Button label="Aggiungi un dispositivo" variant="secondary" onPress={() => router.push('/dispositivi/nuovo')} />
            </Section>
          )}

          <View style={{ gap: space.m }}>
            <Button label="Prenota una riparazione" onPress={() => router.push(routes.newBooking())} />
            <Button label="Scrivi al negozio" variant="secondary" onPress={() => router.push('/assistenza/nuovo')} />
          </View>

          {h.subscription ? (
            <Section title="Il tuo piano">
              <Pressable onPress={() => router.push(routes.plans())} accessibilityRole="button">
                <Slip style={{ gap: space.s }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.m }}>
                    <Txt tone="ink" variant="lead" weight="600">
                      {h.subscription.plan.name}
                    </Txt>
                    <Txt tone={h.subscription.status === 'active' ? 'inkSuccess' : 'inkAlert'} weight="600">
                      {h.subscription.statusLabel}
                    </Txt>
                  </View>
                  {h.subscription.benefitsUsage.map((b) => (
                    <Txt key={b.code} tone="inkMuted">
                      {b.label}: {b.limit == null ? `${b.used} usati` : `${Math.max(0, b.limit - b.used)} su ${b.limit} disponibili`}
                    </Txt>
                  ))}
                  {h.subscription.currentPeriodEnd ? (
                    <Txt tone="inkMuted" variant="small">
                      {h.subscription.cancelAtPeriodEnd ? 'Termina' : 'Si rinnova'} il {formatDate(h.subscription.currentPeriodEnd)}
                    </Txt>
                  ) : null}
                </Slip>
              </Pressable>
            </Section>
          ) : (
            <Section title="Piani di assistenza">
              <Txt tone="secondary">Controlli inclusi e sconti sulle riparazioni, con un canone mensile o annuale.</Txt>
              <Button label="Scopri i piani" variant="secondary" onPress={() => router.push(routes.plans())} />
            </Section>
          )}

          {h.nextCheck ? (
            <Section title="Prossimo controllo">
              <Txt>
                {h.nextCheck.label}, entro il {formatDate(h.nextCheck.dueDate)}.
              </Txt>
            </Section>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function Bell({ count }: { count: number }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => router.push(routes.notifications())}
      accessibilityRole="button"
      accessibilityLabel={count ? `Notifiche, ${count} da leggere` : 'Notifiche'}
      hitSlop={8}
      style={{ width: t.minTouch, height: t.minTouch, alignItems: 'center', justifyContent: 'center' }}
    >
      <IconBell size={26 * t.scale} />
      {count ? (
        <View
          style={{
            position: 'absolute',
            top: 4,
            right: 2,
            minWidth: 20,
            height: 20,
            paddingHorizontal: 5,
            borderRadius: 10,
            backgroundColor: palette.siena,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Txt variant="caption" weight="700" maxFontSizeMultiplier={1.2}>
            {count > 99 ? '99+' : String(count)}
          </Txt>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Chiede il permesso delle notifiche solo dopo aver spiegato a cosa servono. */
function PushInvite() {
  const [status, setStatus] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    pushPermissionStatus().then(setStatus).catch(() => {});
  }, []);
  if (Platform.OS === 'web' || status !== 'undetermined') return null;

  return (
    <Slip style={{ gap: space.m }}>
      <Txt tone="ink" variant="lead" weight="600">
        Ti avvisiamo quando è pronto
      </Txt>
      <Txt tone="inkMuted">
        Notifiche solo per prenotazioni, preventivi, riparazione pronta e pagamenti. Nessuna pubblicità senza il tuo consenso.
      </Txt>
      {message ? <Txt tone="inkAlert">{message}</Txt> : null}
      <Button
        label="Attiva le notifiche"
        variant="ink"
        busy={busy}
        onPress={async () => {
          setBusy(true);
          const r = await setupPush(true);
          setBusy(false);
          if (r.ok) setStatus('granted');
          else setMessage(r.message);
        }}
      />
    </Slip>
  );
}
