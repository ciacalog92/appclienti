import { REPAIR_STATUS_DESCRIPTIONS, REPAIR_STATUS_LABELS, type RepairStatus } from '@bottega/shared';
import type { Ctx } from '../context';

/**
 * Accesso dell'agente ai dati del negozio oltre al listino e agli slot:
 * magazzino, blocco ricambi, stato riparazioni. Fase 1: SOLO dati demo
 * etichettati (numeri di telefono finti +39 000…). In Fase 2 si collega al
 * gestionale reale con la stessa interfaccia.
 */
export interface AgentBackend {
  readonly demo: boolean;
  stock(sku: string): Promise<{ available: boolean | null; note: string }>;
  reservePart(sku: string, bookingRef: string): Promise<boolean>;
  releasePart(sku: string, bookingRef: string): Promise<void>;
  /** Restituisce la scheda solo se codice ritiro E telefono coincidono. */
  repairByCode(code: string, phoneDigits: string): Promise<{ device: string; status: RepairStatus; label: string; description: string } | null>;
}

const DEMO_STOCK: Record<string, boolean> = {
  'IP-CHG': true,
  'IP-BAT-PRE': true,
  'IP-BAT-ORI': false,
  'IP13-SCR-ECO': true,
  'IP13-SCR-PRE': true,
  'IP13-SCR-ORI': false,
  'IP-SCR-PRE': true,
  'IP-SCR-ORI': false,
  'IPAD-CHG': false,
  'MAC-BAT-PRE': true,
};

/** Schede DEMO: telefoni volutamente inesistenti (+39 000 …). */
export const DEMO_REPAIRS: { code: string; phone: string; device: string; status: RepairStatus }[] = [
  { code: 'DEMO4821', phone: '390000000001', device: 'iPhone 13 (DEMO)', status: 'in_repair' },
  { code: 'DEMO7730', phone: '390000000002', device: 'MacBook Air (DEMO)', status: 'ready' },
];

export function normalizePhone(raw: string): string {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 && (d.startsWith('3') || d.startsWith('0'))) d = `39${d}`;
  return d;
}

export class DemoAgentBackend implements AgentBackend {
  readonly demo = true;
  private readonly reserved = new Map<string, string>();

  async stock(sku: string) {
    const v = DEMO_STOCK[sku];
    if (v === undefined) return { available: null, note: 'Disponibilità non registrata: la verifica il negozio (DEMO).' };
    return { available: v, note: v ? 'Disponibile in magazzino (DEMO).' : 'Non disponibile ora: va ordinato, i tempi li conferma il negozio (DEMO).' };
  }

  async reservePart(sku: string, bookingRef: string) {
    if (!DEMO_STOCK[sku]) return false;
    this.reserved.set(bookingRef, sku);
    return true;
  }

  async releasePart(_sku: string, bookingRef: string) {
    this.reserved.delete(bookingRef);
  }

  async repairByCode(code: string, phoneDigits: string) {
    const r = DEMO_REPAIRS.find((x) => x.code === code.toUpperCase() && x.phone === normalizePhone(phoneDigits));
    if (!r) return null;
    return { device: r.device, status: r.status, label: REPAIR_STATUS_LABELS[r.status], description: REPAIR_STATUS_DESCRIPTIONS[r.status] };
  }
}

export function buildAgentBackend(_ctx: Ctx): AgentBackend {
  return new DemoAgentBackend();
}
