import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { formatDateTime } from "@bottega/shared";
import { get } from "../../../lib/api";
import { space } from "../../../theme/tokens";
import { STATUS_LABEL, type ConsoleItem } from "../../../lib/agentConsole";
import {
  Card,
  Choices,
  Group,
  ListRow,
  Pill,
  Screen,
  ScreenState,
  Txt,
} from "../../../ui";

interface Costs {
  budgetUsdPerDay: number;
  rows: {
    day: string;
    model: string;
    replies: number;
    costMicros: number;
    avgLatencyMs: number;
  }[];
  quality: { handoffs: number; pendingDrafts: number; blockedMessages: number };
}

/** Console del negozio per l'agente clienti (solo admin e staff). */
export default function ConsoleAgente() {
  const [filter, setFilter] = useState<string>("all");
  const me = useQuery({
    queryKey: ["agent-console", "me"],
    queryFn: () => get<{ role: "admin" | "staff" }>("/agent/console/me"),
    retry: false,
  });
  const list = useQuery({
    queryKey: ["agent-console", "list", filter],
    queryFn: () =>
      get<{ items: ConsoleItem[] }>(
        `/agent/console/conversations${filter === "all" ? "" : `?status=${filter}`}`,
      ),
    refetchInterval: 15_000,
    enabled: !!me.data,
  });
  const costs = useQuery({
    queryKey: ["agent-console", "costs"],
    queryFn: () => get<Costs>("/agent/console/costs"),
    enabled: me.data?.role === "admin",
  });

  if (!me.data)
    return <ScreenState error={me.error} onRetry={() => me.refetch()} />;
  const items = list.data?.items ?? [];
  const spentToday =
    costs.data?.rows
      .filter(
        (r) =>
          r.day ===
          new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" }),
      )
      .reduce((s, r) => s + r.costMicros, 0) ?? 0;

  return (
    <Screen onRefresh={() => list.refetch()} refreshing={list.isRefetching}>
      <View style={{ gap: space.s }}>
        <Txt variant="h1">Agente clienti</Txt>
        <Txt tone="secondary">
          Fase 1 di prova: numero di test Meta e dati DEMO. Nessun messaggio a
          clienti reali.
        </Txt>
      </View>

      {costs.data ? (
        <Card style={{ gap: space.xs }}>
          <Txt weight="600">Oggi</Txt>
          <Txt tone="secondary">
            Spesa AI {(spentToday / 1_000_000).toFixed(3)} $ su{" "}
            {costs.data.budgetUsdPerDay} $ · {costs.data.quality.handoffs}{" "}
            passate a persona · {costs.data.quality.pendingDrafts} bozze ·{" "}
            {costs.data.quality.blockedMessages} messaggi bloccati
          </Txt>
        </Card>
      ) : null}

      <Choices
        label="Mostra"
        options={[
          { value: "all", label: "Tutte" },
          { value: "human", label: "Da gestire" },
          { value: "bot", label: "Agente" },
          { value: "paused", label: "In pausa" },
        ]}
        value={filter}
        onChange={setFilter}
      />

      {items.length === 0 ? (
        <Txt tone="secondary">
          {list.isLoading ? "Caricamento…" : "Nessuna conversazione."}
        </Txt>
      ) : (
        <Group>
          {items.map((c, i) => (
            <ListRow
              key={c.id}
              title={`${c.name}${c.demo ? " · DEMO" : ""}`}
              subtitle={
                c.lastMessage
                  ? `${c.lastMessage.direction === "in" ? "" : "↩ "}${c.lastMessage.text}`
                  : null
              }
              meta={`${c.channel === "whatsapp" ? "WhatsApp" : "Sito"} · ${STATUS_LABEL[c.status]}${c.drafts ? ` · ${c.drafts} bozze` : ""}${c.lastMessage ? ` · ${formatDateTime(c.lastMessage.at)}` : ""}`}
              right={
                c.handoffReason && c.status === "human" ? (
                  <Pill label="Persona" kind="action" />
                ) : undefined
              }
              last={i === items.length - 1}
              onPress={() => router.push(`/console/${c.id}`)}
            />
          ))}
        </Group>
      )}
    </Screen>
  );
}
