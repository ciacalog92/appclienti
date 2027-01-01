import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { DIAGNOSIS_ANSWERS, DIAGNOSIS_ANSWER_LABELS, routes, type DiagnosisAnswer, type DiagnosisDTO } from '@bottega/shared';
import { errorMessage, post } from '../../../lib/api';
import { keys, useDiagnosis } from '../../../lib/data';
import { queryClient, refreshAfterChange } from '../../../lib/query';
import { useTheme } from '../../../theme/ThemeProvider';
import { palette, radius, space } from '../../../theme/tokens';
import { Button, Card, EstimateSlip, Group, IconCheck, IconSpark, IconTile, ListRow, Pill, Screen, ScreenState, Section, Txt } from '../../../ui';

export default function Diagnosi() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useDiagnosis(id);
  if (!q.data) return <ScreenState error={q.error} onRetry={() => q.refetch()} />;
  return q.data.status === 'questions' ? <Domande d={q.data} /> : <Risultato d={q.data} />;
}

/* ---------------- test guidati, una domanda alla volta ---------------- */

function Domande({ d }: { d: DiagnosisDTO }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, DiagnosisAnswer>>({});
  const send = useMutation({
    mutationFn: (all: Record<string, DiagnosisAnswer>) =>
      post<DiagnosisDTO>(`/diagnosis/${d.id}/answers`, { answers: Object.entries(all).map(([questionId, answer]) => ({ questionId, answer })) }),
    onSuccess: (res) => queryClient.setQueryData(keys.diagnosis(d.id), res),
  });
  const q = d.questions[step]!;
  const total = d.questions.length;

  const choose = (a: DiagnosisAnswer) => {
    const next = { ...answers, [q.id]: a };
    setAnswers(next);
    if (step < total - 1) setStep(step + 1);
    else send.mutate(next);
  };

  if (send.isPending) {
    return (
      <Screen>
        <Card style={{ gap: space.m, alignItems: 'center', paddingVertical: space.huge }}>
          <IconTile size={52}>
            <IconSpark size={28} />
          </IconTile>
          <Txt variant="h3" align="center" accessibilityLiveRegion="polite">
            Sto analizzando le risposte…
          </Txt>
          <Txt tone="secondary" align="center">
            Può volerci qualche secondo.
          </Txt>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Txt variant="small" tone="secondary">
        {d.problemLabel} · {d.device.model}
      </Txt>
      <Progress step={step} total={total} />
      <Txt variant="small" tone="gold" weight="600">
        Domanda {step + 1} di {total}
      </Txt>
      <Txt variant="h2" accessibilityRole="header">
        {q.text}
      </Txt>
      {q.how ? <Txt tone="secondary">{q.how}</Txt> : null}
      <View style={{ gap: space.s, marginTop: space.s }}>
        {DIAGNOSIS_ANSWERS.map((a) => (
          <Button key={a} label={DIAGNOSIS_ANSWER_LABELS[a]} variant={a === 'unsure' ? 'quiet' : 'secondary'} onPress={() => choose(a)} />
        ))}
      </View>
      {send.error ? <Txt tone="alert">{errorMessage(send.error)}</Txt> : null}
      {step > 0 ? <Button label="Domanda precedente" variant="quiet" onPress={() => setStep(step - 1)} /> : null}
    </Screen>
  );
}

function Progress({ step, total }: { step: number; total: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6 }} accessible accessibilityLabel={`Passo ${step + 1} di ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? palette.oro : palette.neroRialzato2 }} />
      ))}
    </View>
  );
}

/* ---------------- risultato ---------------- */

function Risultato({ d }: { d: DiagnosisDTO }) {
  const t = useTheme();
  const r = d.result;
  const handoff = useMutation({
    mutationFn: () => post<DiagnosisDTO>(`/diagnosis/${d.id}/handoff`),
    onSuccess: async (res) => {
      await refreshAfterChange();
      if (res.ticketId) router.push(routes.ticket(res.ticketId));
    },
  });
  if (!r) return <ScreenState />;
  const low = r.nextStep === 'handoff';
  const book = (
    <Button
      label="Prenota una verifica in negozio"
      variant={low ? 'secondary' : 'primary'}
      onPress={() => router.push({ pathname: '/prenota', params: { deviceId: d.device.id, problem: d.problemCategory ?? 'other', description: d.description } })}
    />
  );

  return (
    <Screen>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        <Pill label={d.simulated ? 'Risposta automatica di prova' : 'Risposta generata con AI'} kind={d.simulated ? 'demo' : 'neutral'} />
        <Pill label={`Affidabilità ${r.confidenceLabel.toLowerCase()}`} kind={low ? 'action' : 'success'} />
      </View>

      {r.safetyWarning ? (
        <View
          accessibilityRole="alert"
          style={{ backgroundColor: palette.sienaVelo, borderRadius: radius.card, padding: space.l, gap: space.xs, borderLeftWidth: 4, borderLeftColor: palette.sienaSulNero }}
        >
          <Txt weight="700" tone="alert">
            Attenzione
          </Txt>
          <Txt>{r.safetyWarning}</Txt>
        </View>
      ) : null}

      <Card style={{ gap: space.s }}>
        <Txt variant="small" tone="secondary">
          {d.problemLabel} · {d.device.model}
        </Txt>
        <Txt variant="lead">{r.summary}</Txt>
      </Card>

      <Section title="Cause possibili">
        <Group>
          {r.causes.map((c) => (
            <ListRow key={c.title} title={c.title} subtitle={c.explanation} meta={c.likelihoodLabel} />
          ))}
        </Group>
      </Section>

      {r.tips.length ? (
        <Section title="Cosa puoi provare tu">
          <Card style={{ gap: space.m }}>
            {r.tips.map((tip) => (
              <View key={tip} style={{ flexDirection: 'row', gap: space.m, alignItems: 'flex-start' }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: palette.oro, alignItems: 'center', justifyContent: 'center', marginTop: t.senior ? 4 : 1 }}>
                  <IconCheck size={13} />
                </View>
                <Txt style={{ flex: 1 }}>{tip}</Txt>
              </View>
            ))}
          </Card>
        </Section>
      ) : null}

      {r.estimate ? (
        <Section title="Prezzi dal nostro listino">
          <EstimateSlip estimate={r.estimate} />
        </Section>
      ) : null}

      <View style={{ gap: space.s }}>
        {low ? <Txt tone="secondary">La risposta automatica non è abbastanza sicura: ti conviene parlare con un tecnico.</Txt> : null}
        {!low ? book : null}
        {d.ticketId ? (
          <Button label="Apri la conversazione con il tecnico" variant={low ? 'primary' : 'secondary'} onPress={() => router.push(routes.ticket(d.ticketId!))} />
        ) : (
          <Button
            label="Parla con un tecnico"
            variant={low ? 'primary' : 'secondary'}
            busy={handoff.isPending}
            hint="Apre una chat con il negozio e invia il riepilogo della diagnosi"
            onPress={() => handoff.mutate()}
          />
        )}
        {low ? book : null}
        {handoff.error ? <Txt tone="alert">{errorMessage(handoff.error)}</Txt> : null}
      </View>

      <Txt variant="small" tone="tertiary">
        {d.disclosure} I prezzi arrivano dal listino del negozio, non dall’AI.
      </Txt>
    </Screen>
  );
}
