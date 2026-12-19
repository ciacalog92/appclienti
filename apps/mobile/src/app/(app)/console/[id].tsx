import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { formatDateTime } from "@bottega/shared";
import { errorMessage, get, post } from "../../../lib/api";
import { confirm } from "../../../lib/dialog";
import { palette, radius, space } from "../../../theme/tokens";
import {
  Button,
  Card,
  Choices,
  Field,
  Pill,
  Screen,
  ScreenState,
  Txt,
} from "../../../ui";
import { STATUS_LABEL, type ConsoleItem } from "../../../lib/agentConsole";

interface Detail {
  id: string;
  channel: "whatsapp" | "web";
  status: ConsoleItem["status"];
  demo: boolean;
  name: string;
  contactId: string;
  handoffReason: string | null;
  window24h: boolean;
  consents: {
    service: boolean | null;
    marketing: boolean | null;
    media_diagnosis: boolean | null;
  };
  state: {
    device: { model: string } | null;
    problem: string | null;
    ticket: { kind: string; summary: string } | null;
  };
  messages: {
    id: string;
    direction: "in" | "out" | "internal";
    author: string;
    kind: string;
    text: string;
    flags: string[];
    model: string | null;
    costMicros: number | null;
    at: string;
  }[];
  drafts: { id: string; text: string; at: string }[];
  tools: {
    tool: string;
    outcome: string;
    summary: string;
    ms: number;
    at: string;
  }[];
}

const TEMPLATES: Record<string, { label: string; params: string[] }> = {
  preventivo_pronto: {
    label: "Preventivo pronto",
    params: ["nome", "dispositivo"],
  },
  ritardo_riparazione: {
    label: "Ritardo",
    params: ["nome", "dispositivo", "nuova data"],
  },
  riparazione_pronta: {
    label: "Riparazione pronta",
    params: ["nome", "dispositivo"],
  },
  promemoria_ritiro_24h: {
    label: "Promemoria ritiro",
    params: ["nome", "dispositivo"],
  },
  riprendi_conversazione: { label: "Riprendi chat", params: ["nome"] },
};

const consentLabel = (v: boolean | null) =>
  v === true ? "sì" : v === false ? "no" : "—";

export default function ConsoleConversazione() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ["agent-console", "me"],
    queryFn: () => get<{ role: "admin" | "staff" }>("/agent/console/me"),
    retry: false,
  });
  const q = useQuery({
    queryKey: ["agent-console", "conv", id],
    queryFn: () => get<Detail>(`/agent/console/conversations/${id}`),
    refetchInterval: 10_000,
  });
  const [text, setText] = useState("");
  const [tpl, setTpl] = useState<string | null>(null);
  const [params, setParams] = useState<string[]>([]);
  const [info, setInfo] = useState<string | null>(null);

  const done = (r?: { status?: string; reason?: string | null }) => {
    setInfo(
      r?.status === "blocked"
        ? `Non inviato: ${r.reason}`
        : r?.status === "simulated"
          ? `Simulato: ${r.reason}`
          : r?.status
            ? `Stato: ${r.status}`
            : null,
    );
    return qc.invalidateQueries({ queryKey: ["agent-console"] });
  };
  const action = useMutation({
    mutationFn: (a: string) =>
      post<{ status: string }>(`/agent/console/conversations/${id}/${a}`),
    onSuccess: () => done(),
  });
  const reply = useMutation({
    mutationFn: () =>
      post<{ status: string; reason: string | null }>(
        `/agent/console/conversations/${id}/reply`,
        { text: text.trim() },
      ),
    onSuccess: (r) => {
      setText("");
      return done(r);
    },
  });
  const template = useMutation({
    mutationFn: () =>
      post<{ status: string; reason: string | null }>(
        `/agent/console/conversations/${id}/template`,
        { name: tpl, params },
      ),
    onSuccess: (r) => done(r),
  });
  const draft = useMutation({
    mutationFn: (a: { id: string; d: "approve" | "discard" }) =>
      post<{ status: string; reason: string | null }>(
        `/agent/console/drafts/${a.id}/${a.d}`,
      ),
    onSuccess: (r) => done(r),
  });
  const erase = useMutation({
    mutationFn: (contactId: string) =>
      post(`/agent/console/contacts/${contactId}/erase`),
    onSuccess: () => done(),
  });

  if (!q.data)
    return <ScreenState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;
  const err =
    action.error ?? reply.error ?? template.error ?? draft.error ?? erase.error;

  return (
    <Screen
      footer={
        c.status === "closed" ? undefined : (
          <>
            <Field
              label="Rispondi come negozio"
              value={text}
              onChangeText={setText}
              multiline
              maxLength={1500}
              hint={
                c.window24h
                  ? "Dentro la finestra 24 ore."
                  : "Fuori dalla finestra 24 ore: il testo libero verrà bloccato, usa un template."
              }
            />
            <Button
              label="Invia"
              busy={reply.isPending}
              disabled={!text.trim()}
              onPress={() => reply.mutate()}
            />
          </>
        )
      }
    >
      <View style={{ gap: space.s }}>
        <Txt variant="h2">{c.name}</Txt>
        <View style={{ flexDirection: "row", gap: space.s, flexWrap: "wrap" }}>
          <Pill
            label={STATUS_LABEL[c.status]}
            kind={c.status === "human" ? "action" : "neutral"}
          />
          <Pill label={c.channel === "whatsapp" ? "WhatsApp" : "Chat sito"} />
          {c.demo ? <Pill label="DEMO" kind="demo" /> : null}
          <Pill
            label={c.window24h ? "Finestra 24 h aperta" : "Fuori finestra"}
            kind={c.window24h ? "success" : "neutral"}
          />
        </View>
        {c.handoffReason ? (
          <Txt tone="alert">Motivo passaggio: {c.handoffReason}</Txt>
        ) : null}
        <Txt variant="small" tone="secondary">
          Consensi: servizio {consentLabel(c.consents.service)} · marketing{" "}
          {consentLabel(c.consents.marketing)} · media{" "}
          {consentLabel(c.consents.media_diagnosis)}
          {c.state.device ? ` · ${c.state.device.model}` : ""}
          {c.state.problem ? ` · ${c.state.problem}` : ""}
        </Txt>
      </View>

      <View style={{ flexDirection: "row", gap: space.s, flexWrap: "wrap" }}>
        {c.status === "bot" ? (
          <Button
            label="Pausa agente"
            variant="secondary"
            onPress={() => action.mutate("pause")}
          />
        ) : null}
        {c.status !== "human" ? (
          <Button
            label="Prendo io"
            variant="secondary"
            onPress={() => action.mutate("take")}
          />
        ) : null}
        {c.status !== "bot" && c.status !== "closed" ? (
          <Button
            label="Riattiva agente"
            variant="secondary"
            onPress={() => action.mutate("resume")}
          />
        ) : null}
        {c.status !== "closed" ? (
          <Button
            label="Chiudi"
            variant="secondary"
            onPress={() => action.mutate("close")}
          />
        ) : null}
      </View>
      {info ? <Txt tone="secondary">{info}</Txt> : null}
      {err ? <Txt tone="alert">{errorMessage(err)}</Txt> : null}

      {c.drafts.length ? (
        <View style={{ gap: space.m }}>
          <Txt weight="600">Bozze da approvare</Txt>
          {c.drafts.map((d) => (
            <Card key={d.id} style={{ gap: space.s }}>
              <Txt>{d.text}</Txt>
              <View style={{ flexDirection: "row", gap: space.s }}>
                <Button
                  label="Approva e invia"
                  onPress={() => draft.mutate({ id: d.id, d: "approve" })}
                />
                <Button
                  label="Scarta"
                  variant="secondary"
                  onPress={() => draft.mutate({ id: d.id, d: "discard" })}
                />
              </View>
            </Card>
          ))}
        </View>
      ) : null}

      <View accessibilityRole="list" style={{ gap: space.m }}>
        {c.messages.map((m) => {
          const mine = m.direction === "out";
          const internal = m.direction === "internal";
          return (
            <View
              key={m.id}
              style={{
                alignSelf: internal
                  ? "stretch"
                  : mine
                    ? "flex-end"
                    : "flex-start",
                maxWidth: internal ? "100%" : "88%",
                gap: space.xs,
                padding: space.m,
                borderRadius: radius.carta,
                backgroundColor: internal
                  ? "transparent"
                  : mine
                    ? palette.carta
                    : palette.neroRialzato,
                borderWidth: internal ? 1 : 0,
                borderStyle: "dashed",
                borderColor: palette.filetto,
              }}
            >
              <Txt
                variant="small"
                weight="600"
                tone={internal ? "tertiary" : mine ? "inkGold" : "secondary"}
              >
                {m.author === "customer"
                  ? "Cliente"
                  : m.author === "agent"
                    ? "Agente"
                    : m.author === "staff"
                      ? "Negozio"
                      : "Sistema"}{" "}
                · {formatDateTime(m.at)}
                {m.model
                  ? ` · ${m.model} · ${((m.costMicros ?? 0) / 1_000_000).toFixed(4)} $`
                  : ""}
                {m.flags.length ? ` · nascosti: ${m.flags.join(", ")}` : ""}
              </Txt>
              <Txt tone={internal ? "secondary" : mine ? "ink" : "primary"}>
                {m.text}
              </Txt>
            </View>
          );
        })}
      </View>

      {c.status !== "closed" ? (
        <View style={{ gap: space.m }}>
          <Txt weight="600">Notifica con template</Txt>
          <Choices
            label="Template"
            options={Object.entries(TEMPLATES).map(([value, t]) => ({
              value,
              label: t.label,
            }))}
            value={tpl}
            onChange={(v) => {
              setTpl(v);
              setParams(TEMPLATES[v]!.params.map(() => ""));
            }}
          />
          {tpl
            ? TEMPLATES[tpl]!.params.map((p, i) => (
                <Field
                  key={p}
                  label={p}
                  value={params[i] ?? ""}
                  onChangeText={(v) =>
                    setParams((old) => old.map((x, j) => (j === i ? v : x)))
                  }
                  maxLength={60}
                />
              ))
            : null}
          {tpl ? (
            <Button
              label="Invia template"
              variant="secondary"
              busy={template.isPending}
              disabled={params.some((p) => !p.trim())}
              onPress={() => template.mutate()}
            />
          ) : null}
        </View>
      ) : null}

      {c.tools.length ? (
        <View style={{ gap: space.xs }}>
          <Txt weight="600">Azioni dell’agente</Txt>
          {c.tools.map((t, i) => (
            <Txt key={i} variant="small" tone="secondary">
              {formatDateTime(t.at)} · {t.tool} · {t.outcome} · {t.summary} ·{" "}
              {t.ms} ms
            </Txt>
          ))}
        </View>
      ) : null}

      {me.data?.role === "admin" ? (
        <Button
          label="Cancella i dati di questo contatto"
          variant="secondary"
          onPress={async () => {
            if (
              await confirm(
                "Cancellare i dati?",
                "Testi, media e telefono di questo contatto vengono anonimizzati. Solo l’amministratore può farlo.",
                "Cancella",
                true,
              )
            ) {
              erase.mutate(c.contactId);
            }
          }}
        />
      ) : null}
    </Screen>
  );
}
