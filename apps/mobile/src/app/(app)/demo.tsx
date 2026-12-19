import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { REPAIR_TERMINAL_STATUSES, routes } from '@bottega/shared';
import { errorMessage, post } from '../../lib/api';
import { useBookings, useMeta, useRepairs, useTickets } from '../../lib/data';
import { notify } from '../../lib/dialog';
import { refreshAfterChange } from '../../lib/query';
import { Button, Empty, Group, ListRow, Screen, Section, Txt } from '../../ui';

/**
 * Strumenti della versione dimostrativa: fanno quello che in produzione fa il
 * gestionale del negozio. L'API li rifiuta se la modalità demo è spenta.
 */
export default function Demo() {
  const meta = useMeta();
  const repairs = useRepairs();
  const bookings = useBookings();
  const tickets = useTickets();

  const run = useMutation({
    mutationFn: async (a: { path: string; done: string; open?: string }) => {
      const r = await post<{ id?: string } | undefined>(a.path);
      return { ...a, result: r };
    },
    onSuccess: async (a) => {
      await refreshAfterChange();
      if (a.open) router.push(a.open);
      else notify('Fatto', a.done);
    },
    onError: (e) => notify('Non riuscito', errorMessage(e)),
  });

  if (!meta.data?.demoMode) return <Screen><Empty text="Gli strumenti demo non sono attivi su questo server." /></Screen>;

  const open = (repairs.data ?? []).filter((r) => !REPAIR_TERMINAL_STATUSES.includes(r.status));
  const active = (bookings.data ?? []).filter((b) => b.status === 'requested' || b.status === 'confirmed');
  const waiting = (tickets.data ?? []).filter((t) => t.status !== 'closed');

  return (
    <Screen>
      <Txt tone="secondary">Ogni azione genera la stessa notifica push che il cliente riceverebbe davvero, e la trovi anche nel centro notifiche.</Txt>

      <Section title="Fai avanzare una riparazione">
        {open.length ? (
          <Group>
            {open.map((r, i) => (
              <ListRow
                key={r.id}
                title={`${r.device.model}, ${r.statusLabel.toLowerCase()}`}
                subtitle={`Pratica ${r.code}`}
                accessibilityHint="Porta la riparazione allo stato successivo"
                onPress={() => run.mutate({ path: `/demo/repairs/${r.id}/advance`, done: 'Stato aggiornato.', open: routes.repair(r.id) })}
                last={i === open.length - 1}
              />
            ))}
          </Group>
        ) : (
          <Txt tone="secondary">Nessuna riparazione in corso.</Txt>
        )}
      </Section>

      <Section title="Accetta in negozio una prenotazione">
        {active.length ? (
          <Group>
            {active.map((b, i) => (
              <ListRow
                key={b.id}
                title={b.device.model}
                subtitle={b.problemLabel}
                accessibilityHint="Simula l’arrivo del cliente al banco: nasce la riparazione"
                onPress={() => run.mutate({ path: `/demo/bookings/${b.id}/check-in`, done: 'Dispositivo accettato in negozio.' })}
                last={i === active.length - 1}
              />
            ))}
          </Group>
        ) : (
          <Txt tone="secondary">Nessuna prenotazione attiva.</Txt>
        )}
      </Section>

      <Section title="Risposta del negozio in chat">
        {waiting.length ? (
          <Group>
            {waiting.map((t, i) => (
              <ListRow
                key={t.id}
                title={t.subject}
                subtitle={t.statusLabel}
                onPress={() => run.mutate({ path: `/demo/tickets/${t.id}/reply`, done: 'Il tecnico ha risposto.', open: routes.ticket(t.id) })}
                last={i === waiting.length - 1}
              />
            ))}
          </Group>
        ) : (
          <Txt tone="secondary">Nessuna conversazione aperta.</Txt>
        )}
      </Section>

      <Section title="Promemoria pianificati">
        <Txt tone="secondary">Invia ora i promemoria in scadenza: appuntamenti, ritiro dopo 24 ore, benefici e rinnovi.</Txt>
        <Button label="Esegui i promemoria" variant="secondary" busy={run.isPending} onPress={() => run.mutate({ path: '/demo/jobs/run', done: 'Promemoria elaborati.' })} />
      </Section>
    </Screen>
  );
}
