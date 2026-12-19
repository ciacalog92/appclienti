/** Tipi condivisi dalle schermate della console agente. */
export interface ConsoleItem {
  id: string;
  channel: "whatsapp" | "web";
  status: "bot" | "paused" | "human" | "closed";
  name: string;
  demo: boolean;
  handoffReason: string | null;
  window24h: boolean;
  lastMessage: { text: string; at: string; direction: string } | null;
  drafts: number;
}

export const STATUS_LABEL: Record<ConsoleItem["status"], string> = {
  bot: "Agente attivo",
  paused: "Agente in pausa",
  human: "Da gestire",
  closed: "Chiusa",
};
