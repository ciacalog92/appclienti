import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState, type ComponentType } from "react";
import { View } from "react-native";
import { routes } from "@bottega/shared";
import { errorMessage, get } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";
import { APP_VERSION } from "../../../lib/config";
import { useFeatures, useMeta } from "../../../lib/data";
import { confirm } from "../../../lib/dialog";
import { palette, space } from "../../../theme/tokens";
import {
  Card,
  Group,
  IconBell,
  IconDocument,
  IconLock,
  IconPerson,
  IconPhone,
  IconShield,
  IconSpark,
  IconText,
  IconTile,
  IconDevice,
  ListRow,
  Screen,
  Txt,
} from "../../../ui";

type Icon = ComponentType<{ size?: number; color?: string }>;
type Link = { title: string; subtitle?: string; to: string; Icon: Icon };

export default function Profilo() {
  const { user, signOut, signOutEverywhere } = useAuth();
  const meta = useMeta();
  const consoleRole = useQuery({
    queryKey: ["agent-console", "me"],
    queryFn: () => get<{ role: "admin" | "staff" }>("/agent/console/me"),
    retry: false,
    staleTime: 300_000,
  });
  const features = useFeatures();
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;

  const initials = user.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  const account: Link[] = [
    { title: "Piani di assistenza", to: routes.plans(), Icon: IconShield },
    {
      title: "Famiglia e azienda",
      subtitle: "Dispositivi condivisi, permessi e approvazioni",
      to: routes.orgs(),
      Icon: IconPerson,
    },
    {
      title: "Documenti",
      subtitle: "Ricevute, garanzie e contratti",
      to: routes.documents(),
      Icon: IconDocument,
    },
    { title: "Notifiche", to: routes.notifications(), Icon: IconBell },
  ];
  const settings: Link[] = [
    {
      title: "Accessibilità",
      subtitle: user.seniorMode
        ? "Testo grande attivo"
        : "Testo e pulsanti più grandi",
      to: "/impostazioni/accessibilita",
      Icon: IconText,
    },
    ...(features.smsVerification
      ? [
          {
            title: "Numero di telefono",
            subtitle: user.phone
              ? user.phoneVerified
                ? `${user.phone}, verificato`
                : `${user.phone}, da verificare`
              : "Da aggiungere",
            to: "/impostazioni/telefono",
            Icon: IconPhone,
          },
        ]
      : []),
    { title: "Privacy e consensi", to: routes.privacy(), Icon: IconLock },
    {
      title: "Sessioni attive",
      subtitle: "Dove hai effettuato l’accesso",
      to: "/impostazioni/sessioni",
      Icon: IconDevice,
    },
  ];

  const rows = (links: Link[]) =>
    links.map((l) => (
      <ListRow
        key={l.to}
        title={l.title}
        subtitle={l.subtitle}
        left={
          <IconTile>
            <l.Icon size={18} />
          </IconTile>
        }
        onPress={() => router.push(l.to)}
      />
    ));

  return (
    <Screen tabRoot title="Profilo">
      <Card
        style={{ flexDirection: "row", alignItems: "center", gap: space.l }}
      >
        <View
          accessible={false}
          style={{
            width: 60,
            height: 60,
            borderRadius: 30,
            backgroundColor: palette.oroVelo,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Txt variant="h2" tone="gold">
            {initials}
          </Txt>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="h3">{user.fullName}</Txt>
          <Txt variant="small" tone="secondary">
            {user.email}
          </Txt>
          {user.identities.length ? (
            <Txt variant="caption" tone="tertiary">
              Collegato a{" "}
              {user.identities
                .map((i) => (i === "apple" ? "Apple" : "Google"))
                .join(" e ")}
            </Txt>
          ) : null}
        </View>
      </Card>

      <Group>{rows(account)}</Group>
      <Group>{rows(settings)}</Group>

      {consoleRole.data ? (
        <Group
          footer={
            <Txt variant="caption" tone="tertiary">
              Conversazioni WhatsApp e chat sito dell’agente clienti. Visibile
              solo al negozio.
            </Txt>
          }
        >
          <ListRow
            title="Console agente clienti"
            subtitle={
              consoleRole.data.role === "admin" ? "Amministratore" : "Staff"
            }
            left={
              <IconTile>
                <IconShield size={18} />
              </IconTile>
            }
            onPress={() => router.push("/console")}
          />
        </Group>
      ) : null}

      {meta.data?.demoMode ? (
        <Group
          footer={
            <Txt variant="caption" tone="tertiary">
              Simula le azioni del negozio: avanzare una riparazione, rispondere
              in chat, inviare i promemoria.
            </Txt>
          }
        >
          <ListRow
            title="Strumenti demo"
            left={
              <IconTile>
                <IconSpark size={18} />
              </IconTile>
            }
            onPress={() => router.push("/demo")}
          />
        </Group>
      ) : null}

      <Group footer={error ? <Txt tone="alert">{error}</Txt> : undefined}>
        <ListRow
          title="Esci"
          destructive
          onPress={async () => {
            if (
              await confirm(
                "Uscire?",
                "Su questo telefono non riceverai più notifiche finché non accedi di nuovo.",
                "Esci",
                true,
              )
            )
              await signOut();
          }}
        />
        <ListRow
          title="Esci da tutti i dispositivi"
          destructive
          onPress={async () => {
            if (
              !(await confirm(
                "Uscire ovunque?",
                "Chiudiamo l’accesso su tutti i telefoni, tablet e browser, compreso questo.",
                "Esci ovunque",
                true,
              ))
            )
              return;
            try {
              await signOutEverywhere();
            } catch (e) {
              setError(errorMessage(e));
            }
          }}
        />
      </Group>

      <View
        style={{
          gap: space.xs,
          alignItems: "center",
          paddingHorizontal: space.l,
        }}
      >
        {meta.data ? (
          <Txt variant="caption" tone="tertiary" align="center">
            {meta.data.disclaimer}
          </Txt>
        ) : null}
        <Txt variant="caption" tone="tertiary">
          Versione {APP_VERSION}
        </Txt>
      </View>
    </Screen>
  );
}
