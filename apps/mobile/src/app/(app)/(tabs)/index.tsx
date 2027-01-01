import { router } from 'expo-router';
import { useEffect, useState, type ComponentType } from 'react';
import { Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { REPAIR_PROGRESS, formatDate, formatDateTime, formatTime, routes } from '@bottega/shared';
import { useDevices, useFeatures, useHome, useUnreadCount } from '../../../lib/data';
import { takePendingLink } from '../../../lib/pendingLink';
import { pushPermissionStatus, setupPush } from '../../../lib/push';
import { useTheme } from '../../../theme/ThemeProvider';
import { palette, radius, space } from '../../../theme/tokens';
import { contentWidth } from '../../../ui/Cornice';
import { useSideInset } from '../../../ui/dock/SideDock';
import {
  Button,
  Card,
  ErrorNote,
  IconBell,
  IconCalendar,
  IconChat,
  IconChevron,
  IconForCategory,
  IconPlus,
  IconDocument,
  IconShield,
  IconSpark,
  IconTile,
  IconWrench,
  Loading,
  Group,
  ListRow,
  SienaFooter,
  Pill,
  Screen,
  Section,
  Slip,
  Txt,
} from '../../../ui';

export default function Home() {
  const home = useHome();
  const unread = useUnreadCount();
  const h = home.data;
  useEffect(() => {
    const pending = takePendingLink();
    if (pending) router.push({ pathname: '/collega', params: { c: pending } });
  }, []);

  return (
    <Screen
      tabRoot
      illustrated
      atelier
      title={h ? `Ciao, ${h.firstName}` : 'Ciao'}
      onRefresh={() => Promise.all([home.refetch(), unread.refetch()])}
      refreshing={home.isRefetching}
    >
      {home.isPending ? <Loading /> : null}
      {home.error ? <ErrorNote error={home.error} onRetry={() => home.refetch()} /> : null}

      {h ? (
        <>
          <PushInvite />

          {h.activeRepair ? <ActiveRepair repair={h.activeRepair} /> : null}

          <QuickActions />

          <MyDevices />

          {h.nextBooking ? (
            <Section title="Prossimo appuntamento">
              <Pressable onPress={() => router.push(routes.booking(h.nextBooking!.id))} accessibilityRole="button">
                <Slip style={{ flexDirection: 'row', gap: space.l, alignItems: 'center' }}>
                  <DateBadge iso={h.nextBooking.startsAt} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt tone="ink" weight="600">
                      Ore {formatTime(h.nextBooking.startsAt)}, {h.nextBooking.location.name}
                    </Txt>
                    <Txt tone="inkMuted" variant="small">
                      {h.nextBooking.device.model}: {h.nextBooking.problemLabel.toLowerCase()}
                    </Txt>
                    <Txt tone="inkMuted" variant="small">
                      {h.nextBooking.location.address}
                    </Txt>
                  </View>
                </Slip>
              </Pressable>
            </Section>
          ) : null}

          {h.subscription ? (
            <Section title="Il tuo piano">
              <Card onPress={() => router.push(routes.plans())} accessibilityLabel={`Piano ${h.subscription.plan.name}, ${h.subscription.statusLabel}`} style={{ gap: space.m }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
                  <IconTile>
                    <IconShield size={18} />
                  </IconTile>
                  <Txt weight="600" style={{ flex: 1 }}>
                    {h.subscription.plan.name}
                  </Txt>
                  <Pill label={h.subscription.statusLabel} kind={h.subscription.status === 'active' ? 'success' : 'action'} />
                </View>
                {h.subscription.benefitsUsage.map((b) => (
                  <BenefitBar key={b.code} label={b.label} used={b.used} limit={b.limit} />
                ))}
                {h.subscription.currentPeriodEnd ? (
                  <Txt variant="small" tone="tertiary">
                    {h.subscription.cancelAtPeriodEnd ? 'Termina' : 'Si rinnova'} il {formatDate(h.subscription.currentPeriodEnd)}
                  </Txt>
                ) : null}
              </Card>
            </Section>
          ) : (
            <Card onPress={() => router.push(routes.plans())} accessibilityLabel="Scopri i piani di assistenza" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
              <IconTile>
                <IconShield size={18} />
              </IconTile>
              <View style={{ flex: 1 }}>
                <Txt weight="600">Piani di assistenza</Txt>
                <Txt variant="small" tone="secondary">
                  Controlli inclusi e sconti sulle riparazioni
                </Txt>
              </View>
              <IconChevron />
            </Card>
          )}

          {h.nextCheck ? (
            <Card style={{ flexDirection: 'row', gap: space.m, alignItems: 'center' }}>
              <IconTile tone="success">
                <IconCalendar size={18} color={palette.verdeSulNero} />
              </IconTile>
              <Txt variant="small" tone="secondary" style={{ flex: 1 }}>
                {h.nextCheck.label}, entro il {formatDate(h.nextCheck.dueDate)}
              </Txt>
            </Card>
          ) : null}

          <SienaFooter />
        </>
      ) : null}
    </Screen>
  );
}

type Repair = NonNullable<NonNullable<ReturnType<typeof useHome>['data']>['activeRepair']>;

function ActiveRepair({ repair }: { repair: Repair }) {
  const { width, fontScale } = useWindowDimensions();
  const { senior } = useTheme();
  const stacked = senior || width < 375 * fontScale;
  const steps = REPAIR_PROGRESS.length;
  const at = Math.max(0, REPAIR_PROGRESS.indexOf(repair.status));
  return (
    <Card
      onPress={() => router.push(routes.repair(repair.id))}
      accessibilityLabel={`Riparazione ${repair.code}, ${repair.device.model}: ${repair.statusLabel}. ${repair.statusDescription}`}
      style={{ gap: space.m, borderWidth: repair.needsAction ? 1 : 0, borderColor: palette.sienaSulNero }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <IconTile tone={repair.needsAction ? 'alert' : 'gold'}>
          <IconWrench size={18} color={repair.needsAction ? palette.sienaSulNero : palette.oro} />
        </IconTile>
        <View style={{ flex: 1 }}>
          <Txt variant="caption" tone="tertiary">
            In laboratorio
          </Txt>
          <Txt weight="600">{repair.device.model}</Txt>
          {stacked && <View style={{ marginTop: space.xs }}><Pill label={repair.needsAction ? 'Serve una risposta' : repair.statusLabel} kind={repair.needsAction ? 'action' : 'neutral'} /></View>}
        </View>
        {!stacked && <Pill label={repair.needsAction ? 'Serve una risposta' : repair.statusLabel} kind={repair.needsAction ? 'action' : 'neutral'} />}
      </View>
      <View accessible={false} style={{ flexDirection: 'row', gap: 3 }}>
        {Array.from({ length: steps }, (_, i) => (
          <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= at ? palette.oro : palette.neroRialzato2 }} />
        ))}
      </View>
      <Txt variant="small" tone="secondary">
        {repair.statusDescription}
      </Txt>
      {repair.estimatedReadyAt ? (
        <Txt variant="caption" tone="tertiary">
          Pronta indicativamente {formatDateTime(repair.estimatedReadyAt)}
        </Txt>
      ) : null}
      {repair.needsAction ? <Button label="Rispondi al preventivo" onPress={() => router.push(routes.repairQuote(repair.id))} /> : null}
    </Card>
  );
}

/** I dispositivi in fila orizzontale, come schede da sfogliare. */
function MyDevices() {
  const devices = useDevices();
  const list = devices.data ?? [];
  const { width } = useWindowDimensions();
  const side = useSideInset();
  // La fila scorre fino al bordo dello schermo, sotto il vetro del dock laterale.
  const bleed = width - side <= contentWidth ? side : 0;
  return (
    <View style={{ gap: space.m }}>
      <Pressable
        onPress={() => router.push(routes.devices())}
        accessibilityRole="button"
        accessibilityLabel="I miei dispositivi, vedi tutti"
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, alignSelf: 'flex-start', minHeight: 44 }}
      >
        <Txt variant="h3" weight="700">I miei dispositivi</Txt>
        <IconChevron size={18} color={palette.avorioTenue} />
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginLeft: -space.l, marginRight: -space.l - bleed }} contentContainerStyle={{ paddingLeft: space.l, paddingRight: space.l + bleed, gap: space.m }}>
        {list.map((d) => (
          <Card
            key={d.id}
            onPress={() => router.push(routes.device(d.id))}
            accessibilityLabel={`${d.nickname ?? d.model}, ${d.model}`}
            style={{ width: 168, minHeight: 184, alignItems: 'center', justifyContent: 'center', gap: space.s, paddingVertical: space.xl }}
          >
            <IconForCategory category={d.category} size={64} color={palette.avorio} />
            <Txt variant="h3" weight="600" align="center" numberOfLines={1} style={{ alignSelf: 'stretch', marginTop: space.s }}>
              {d.nickname ?? d.model}
            </Txt>
            <Txt variant="small" tone="secondary" align="center" numberOfLines={2}>
              {d.nickname ? d.model : d.categoryLabel}
            </Txt>
          </Card>
        ))}
        <Card
          onPress={() => router.push('/dispositivi/nuovo')}
          accessibilityLabel="Aggiungi un dispositivo"
          style={{ width: 168, minHeight: 184, alignItems: 'center', justifyContent: 'center', gap: space.m }}
        >
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: palette.neroRialzato2, alignItems: 'center', justifyContent: 'center' }}>
            <IconPlus size={28} />
          </View>
          <Txt variant="body" weight="600" align="center">
            Aggiungi un dispositivo
          </Txt>
        </Card>
      </ScrollView>
    </View>
  );
}

function QuickActions() {
  const f = useFeatures();
  const all: ({ label: string; Icon: ComponentType<{ size?: number; color?: string }>; to: string } | false)[] = [
    f.linkRepairByCode && { label: 'Collega una riparazione', Icon: IconWrench, to: '/collega' },
    f.bookings && { label: 'Prenota', Icon: IconCalendar, to: routes.newBooking() },
    f.aiDiagnosis && { label: 'Diagnosi guidata', Icon: IconSpark, to: routes.diagnosis() },
    f.supportChat && { label: 'Scrivi al negozio', Icon: IconChat, to: '/assistenza/nuovo' },
    { label: 'Documenti', Icon: IconDocument, to: routes.documents() },
    !f.supportChat && { label: 'Piani di assistenza', Icon: IconShield, to: routes.plans() },
  ];
  const items = all.filter((x): x is Exclude<typeof x, false> => !!x);
  return (
    <Section title="Servizi">
      <Group>
        {items.map(({ label, Icon, to }) => (
          <ListRow
            key={label}
            title={label}
            onPress={() => router.push(to)}
            left={
              <IconTile size={44}>
                <Icon size={24} />
              </IconTile>
            }
          />
        ))}
      </Group>
    </Section>
  );
}

function BenefitBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const left = limit == null ? null : Math.max(0, limit - used);
  return (
    <View accessible accessibilityLabel={`${label}: ${limit == null ? `${used} usati` : `${left} su ${limit} disponibili`}`} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.m }}>
        <Txt variant="small" style={{ flex: 1 }}>
          {label}
        </Txt>
        <Txt variant="small" tone="secondary" tabular>
          {limit == null ? `${used} usati` : `${left} di ${limit}`}
        </Txt>
      </View>
      {limit ? (
        <View style={{ height: 4, borderRadius: 2, backgroundColor: palette.neroRialzato2, overflow: 'hidden' }}>
          <View style={{ width: `${Math.round(((left ?? 0) / limit) * 100)}%`, height: 4, backgroundColor: palette.oro }} />
        </View>
      ) : null}
    </View>
  );
}

const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const DAYS = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];

/** Data come il foglietto di un calendario da tavolo. */
function DateBadge({ iso }: { iso: string }) {
  const d = new Date(iso);
  return (
    <View accessible={false} style={{ width: 56, borderRadius: radius.campo, overflow: 'hidden', backgroundColor: palette.cartaRiga, alignItems: 'center' }}>
      <View style={{ alignSelf: 'stretch', backgroundColor: palette.sienaPieno, paddingVertical: 2, alignItems: 'center' }}>
        <Txt variant="caption" weight="700" style={{ color: '#FFFFFF' }}>
          {MONTHS[d.getMonth()]}
        </Txt>
      </View>
      <Txt variant="h1" tone="ink" tabular style={{ marginTop: 2 }}>
        {String(d.getDate())}
      </Txt>
      <Txt variant="caption" tone="inkMuted" style={{ marginBottom: 4 }}>
        {DAYS[d.getDay()]}
      </Txt>
    </View>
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
    <Card style={{ gap: space.m }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <IconTile>
          <IconBell size={18} />
        </IconTile>
        <Txt weight="600" style={{ flex: 1 }}>
          Ti avvisiamo quando è pronto
        </Txt>
      </View>
      <Txt variant="small" tone="secondary">
        Notifiche solo per prenotazioni, preventivi, riparazione pronta e pagamenti. Nessuna pubblicità senza il tuo consenso.
      </Txt>
      {message ? <Txt tone="alert">{message}</Txt> : null}
      <Button
        label="Attiva le notifiche"
        busy={busy}
        onPress={async () => {
          setBusy(true);
          const r = await setupPush(true);
          setBusy(false);
          if (r.ok) setStatus('granted');
          else setMessage(r.message);
        }}
      />
    </Card>
  );
}
