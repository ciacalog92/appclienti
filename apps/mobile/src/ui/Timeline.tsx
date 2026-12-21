import { Image, View } from 'react-native';
import {
  REPAIR_PROGRESS,
  REPAIR_STATUS_LABELS,
  formatDateTime,
  type RepairDTO,
  type RepairEventDTO,
  type RepairStatus,
} from '@bottega/shared';
import { useTheme } from '../theme/ThemeProvider';
import { palette, radius, space } from '../theme/tokens';
import { IconCheck } from './Icons';
import { Txt } from './Txt';

/**
 * Percorso della riparazione: tappe numerate con nodi d'oro. Le tappe
 * facoltative (attesa approvazione, attesa ricambio) compaiono solo se
 * sono avvenute o sono quella attuale.
 */
export function RepairTimeline({ repair }: { repair: RepairDTO }) {
  const t = useTheme();
  const seen = new Set(repair.events.map((e) => e.status));
  const optional: RepairStatus[] = ['awaiting_approval', 'awaiting_part'];
  const cancelled = repair.status === 'cancelled';

  const steps: RepairStatus[] = cancelled
    ? [...REPAIR_PROGRESS.filter((s) => seen.has(s)), 'cancelled']
    : REPAIR_PROGRESS.filter((s) => !optional.includes(s) || seen.has(s) || s === repair.status || (s === 'awaiting_approval' && !!repair.quote));
  const currentIndex = steps.indexOf(repair.status);
  const node = 22 * t.scale;

  return (
    <View accessibilityRole="list" accessibilityLabel="Avanzamento della riparazione">
      {steps.map((status, i) => {
        const state = i < currentIndex ? 'done' : i === currentIndex ? 'current' : 'next';
        const events = repair.events.filter((e) => e.status === status);
        const last = events[events.length - 1];
        const isLast = i === steps.length - 1;
        const stateLabel = state === 'done' ? 'completata' : state === 'current' ? 'in corso' : 'da fare';
        return (
          <View
            key={status}
            accessible
            accessibilityLabel={`Tappa ${i + 1} di ${steps.length}: ${REPAIR_STATUS_LABELS[status]}, ${stateLabel}${last ? `, ${formatDateTime(last.occurredAt)}` : ''}${last?.note ? `. ${last.note}` : ''}`}
            style={{ flexDirection: 'row', gap: space.m }}
          >
            <View style={{ alignItems: 'center', width: node }}>
              <View
                style={{
                  width: node,
                  height: node,
                  borderRadius: node / 2,
                  borderWidth: state === 'done' ? 0 : 2,
                  borderColor: state === 'next' ? palette.filetto : status === 'cancelled' ? palette.sienaSulNero : palette.oro,
                  backgroundColor: state === 'done' ? palette.avorio : state === 'current' ? palette.oroVelo : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {state === 'done' ? <IconCheck size={node * 0.62} /> : state === 'current' ? <View style={{ width: node * 0.4, height: node * 0.4, borderRadius: node, backgroundColor: status === 'cancelled' ? palette.sienaSulNero : palette.oro }} /> : null}
              </View>
              {!isLast ? (
                <View style={{ width: 2, flex: 1, minHeight: space.l, marginVertical: 3, borderRadius: 1, backgroundColor: palette.filetto }} />
              ) : null}
            </View>
            <View style={{ flex: 1, paddingBottom: isLast ? 0 : space.l, paddingTop: 0, gap: 2 }}>
              <Txt variant={state === 'current' ? 'lead' : 'body'} weight={state === 'current' ? '700' : '500'} tone={state === 'next' ? 'tertiary' : 'primary'}>
                {REPAIR_STATUS_LABELS[status]}
              </Txt>
              {last ? (
                <Txt variant="small" tone="secondary" tabular>
                  {formatDateTime(last.occurredAt)}
                  {last.technicianName ? `, ${last.technicianName}` : ''}
                </Txt>
              ) : null}
              {events.map((e) => (
                <EventDetail key={e.id} event={e} />
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function EventDetail({ event }: { event: RepairEventDTO }) {
  if (!event.note && !event.photos.length) return null;
  return (
    <View style={{ gap: space.s, marginTop: space.xs }}>
      {event.note ? <Txt tone="secondary">{event.note}</Txt> : null}
      {event.photos.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {event.photos.map((p) => (
            <Image
              key={p.id}
              source={{ uri: p.url }}
              accessibilityLabel={p.caption ?? (p.stage === 'before' ? 'Foto prima della riparazione' : 'Foto dopo la riparazione')}
              style={{ width: 96, height: 96, borderRadius: radius.campo, backgroundColor: palette.neroRialzato }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
