import { formatEuro, PART_TIER_DESCRIPTIONS, PART_TIER_LABELS, PART_TIERS, PROBLEM_CATEGORIES, type ProblemCategory } from '@bottega/shared';
import { z } from 'zod';
import { pickupCode, sha256, uuid } from '../../lib/crypto';
import type { AgentContactRow, AgentConversationRow, PriceListItemRow } from '../../infra/store/schema';
import type { AgentToolDef } from '../../infra/ai/agent';
import { audit } from '../audit';
import { nowIso, type Ctx } from '../context';
import { enqueueOut, handoff, logTool, note, saveConversation, setState, today } from './actions';
import { normalizePhone } from './backend';
import { redactForAudit } from './redact';

/**
 * Gli unici otto strumenti dell'agente. Nessun accesso libero al database:
 * ogni strumento ha input tipizzato (zod, `strict`), controlla i permessi e
 * lascia una riga di audit in `agent_tool_calls`.
 */

export interface ToolCtx {
  ctx: Ctx;
  conv: AgentConversationRow;
  contact: AgentContactRow;
  /** Messaggio del cliente di questo turno (già ripulito da password e carte). */
  customerText: string;
  buttonId: string | null;
}

interface ToolSpec<S extends z.ZodObject> {
  name: string;
  description: string;
  input: S;
  run(t: ToolCtx, input: z.output<S>): Promise<{ result: Record<string, unknown>; summary: string; outcome?: 'ok' | 'denied' }>;
}

const tool = <S extends z.ZodObject>(spec: ToolSpec<S>) => spec;

const MAX_CODE_ATTEMPTS = 3;

/** Codice prenotazione: 8 caratteri leggibili con almeno una cifra (così i filtri lo riconoscono e lo nascondono nei log). */
function bookingCode(): string {
  for (;;) {
    const c = pickupCode(8);
    if (/\d/.test(c) && /[A-Z]/.test(c)) return c;
  }
}
const AFFIRMATIVE = /^\s*(s[iì]|confermo|conferma|ok|okay|va bene|perfetto|certo|d'accordo)\b/i;

const fmtWhen = (iso: string) =>
  new Date(iso)
    .toLocaleString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' })
    .replace(',', '');

function modelScore(item: PriceListItemRow, model: string): number {
  if (item.model_match === '*') return 1;
  return model.toLowerCase().includes(item.model_match.toLowerCase()) ? 2 + item.model_match.length : 0;
}

async function shopLocation(ctx: Ctx) {
  const locs = await ctx.store.table('locations').findMany({ active: true });
  return locs.find((l) => l.service_modes.includes('in_store')) ?? null;
}

async function freeSlots(ctx: Ctx, days: number) {
  const loc = await shopLocation(ctx);
  if (!loc) return { loc: null, slots: [] };
  const from = today(ctx);
  const now = ctx.clock.now().getTime();
  const taken = new Set(
    (await ctx.store.table('agent_bookings').findMany({ status: 'confirmed', starts_at: { gte: ctx.clock.now().toISOString() } })).map((b) => b.slot_id),
  );
  const slots = (await ctx.gestionale.getSlots({ locationId: loc.id, serviceMode: 'in_store', from, days }))
    .filter((s) => new Date(s.startsAt).getTime() > now && !taken.has(s.id));
  return { loc, slots };
}

async function codeAttempt(t: ToolCtx, ok: boolean): Promise<{ blocked: boolean; left: number }> {
  const { ctx, conv } = t;
  const day = today(ctx);
  const used = conv.code_attempts_day === day ? conv.code_attempts : 0;
  if (ok) {
    await saveConversation(ctx, conv, { code_attempts: 0, code_attempts_day: day });
    return { blocked: false, left: MAX_CODE_ATTEMPTS };
  }
  const next = used + 1;
  await saveConversation(ctx, conv, { code_attempts: next, code_attempts_day: day });
  if (next >= MAX_CODE_ATTEMPTS) {
    await handoff(ctx, conv, 'tre codici errati', { tellCustomer: false });
    return { blocked: true, left: 0 };
  }
  return { blocked: false, left: MAX_CODE_ATTEMPTS - next };
}

const codesBlocked = (t: ToolCtx) => t.conv.code_attempts_day === today(t.ctx) && t.conv.code_attempts >= MAX_CODE_ATTEMPTS;

/* ------------------------------------------------------------------ */

const cercaPrezzo = tool({
  name: 'cerca_prezzo',
  description:
    'Cerca nel listino ufficiale del negozio i prezzi per un intervento. Restituisce le opzioni Economy/Premium/Originale con prezzo, garanzia e avvisi. Unica fonte di prezzi: non citare mai cifre che non arrivano da qui.',
  input: z.strictObject({
    categoria: z.enum(['iphone', 'ipad', 'mac']),
    modello: z.string().min(2).max(60).describe('es. "iPhone 13", "MacBook Air M1"'),
    problema: z.enum(PROBLEM_CATEGORIES),
  }),
  async run({ ctx, conv }, i) {
    const items = await ctx.store.table('price_list_items').findMany({ device_category: i.categoria, problem_category: i.problema as ProblemCategory, active: true });
    const scored = items.map((it) => ({ it, s: modelScore(it, i.modello) })).filter((x) => x.s > 0);
    const best = Math.max(0, ...scored.map((x) => x.s));
    const chosen = scored.filter((x) => x.s === best).map((x) => x.it);
    if (chosen.length === 0) {
      return { result: { trovato: false, messaggio: 'Voce non presente nel listino: serve un preventivo del negozio.' }, summary: 'nessuna voce' };
    }
    const order = (t: string | null) => (t ? PART_TIERS.indexOf(t as (typeof PART_TIERS)[number]) : -1);
    chosen.sort((a, b) => order(a.part_tier) - order(b.part_tier));
    await setState(ctx, conv, {
      knownPricesCents: [...new Set([...(conv.state.knownPricesCents ?? []), ...chosen.map((c) => c.price_cents)])],
      knownMinutes: [...new Set([...(conv.state.knownMinutes ?? []), ...chosen.map((c) => c.duration_minutes)])],
      device: { category: i.categoria, model: i.modello },
      problem: i.problema,
    });
    const demo = chosen[0]!.list_version.startsWith('demo');
    return {
      result: {
        trovato: true,
        demo,
        listino: chosen[0]!.list_version,
        opzioni: chosen.map((c) => ({
          sku: c.sku,
          intervento: c.repair_type,
          livello: c.part_tier ? PART_TIER_LABELS[c.part_tier] : null,
          descrizione_livello: c.part_tier ? PART_TIER_DESCRIPTIONS[c.part_tier] : null,
          prezzo_euro: formatEuro(c.price_cents),
          durata_minuti: c.duration_minutes,
          garanzia_mesi: c.warranty_months,
          avviso: c.is_downgrade
            ? 'Attenzione: questa opzione monta un display LCD al posto dell’originale OLED: colori, contrasto e consumi non sono uguali all’originale.'
            : null,
        })),
        regole: [
          'Prezzi IVA inclusa dal listino; il prezzo finale è quello del preventivo dopo la verifica in negozio.',
          'Sconto studenti 15% con tessera valida, non cumulabile con altre promozioni.',
          'Scratch card 10 € non cumulabile con altre promozioni (sconto studenti compreso).',
          'Garanzia: solo quella indicata per ciascuna opzione.',
        ],
        nota: demo ? 'ATTENZIONE: listino DEMO, prezzi di prova.' : 'Prezzi dal listino ufficiale.',
      },
      summary: `${chosen.length} opzioni`,
    };
  },
});

const verificaMagazzino = tool({
  name: 'verifica_magazzino',
  description: 'Verifica se il ricambio di una voce di listino (sku da cerca_prezzo) è disponibile in magazzino. Non dà tempi di arrivo.',
  input: z.strictObject({ sku: z.string().min(2).max(40) }),
  async run({ ctx }, i) {
    const item = await ctx.store.table('price_list_items').findOne({ sku: i.sku, active: true });
    if (!item) return { result: { errore: 'Sku non presente nel listino' }, summary: 'sku sconosciuto', outcome: 'denied' };
    const s = await ctx.agentBackend.stock(i.sku);
    return { result: { sku: i.sku, disponibile: s.available, nota: s.note }, summary: `disponibile=${String(s.available)}` };
  },
});

const slotDisponibili = tool({
  name: 'slot_disponibili',
  description: 'Orari liberi in negozio presi dal gestionale (al massimo 14 giorni). Mostra al cliente solo questi.',
  input: z.strictObject({ giorni: z.number().int().min(1).max(14) }),
  async run({ ctx }, i) {
    const { slots } = await freeSlots(ctx, i.giorni);
    return { result: { slot: slots.slice(0, 8).map((s) => ({ slot_id: s.id, quando: fmtWhen(s.startsAt) })) }, summary: `${Math.min(8, slots.length)} slot` };
  },
});

const creaPrenotazione = tool({
  name: 'crea_prenotazione',
  description:
    'Prenota un appuntamento in negozio. Prima chiamala con confermato=false per avere il riepilogo da far confermare; poi, SOLO dopo che il cliente ha risposto sì, con confermato=true e gli stessi dati.',
  input: z.strictObject({
    slot_id: z.string().min(5).max(200),
    nome: z.string().min(1).max(60).describe('nome del cliente per l’appuntamento'),
    modello: z.string().min(2).max(60),
    problema: z.enum(PROBLEM_CATEGORIES),
    sku: z.string().max(40).nullable().describe('voce di listino scelta, se c’è'),
    confermato: z.boolean(),
  }),
  async run(t, i) {
    const { ctx, conv, contact } = t;
    const { loc, slots } = await freeSlots(ctx, 14);
    const slot = slots.find((s) => s.id === i.slot_id);
    if (!slot || !loc) return { result: { prenotato: false, errore: 'Orario non più disponibile: proponi altri slot.' }, summary: 'slot non valido', outcome: 'denied' };
    if (!i.confermato) {
      await setState(ctx, conv, { pendingBooking: { slotId: slot.id, startsAt: slot.startsAt, deviceModel: i.modello, problem: i.problema, sku: i.sku, name: i.nome } });
      return {
        result: { serve_conferma: true, riepilogo: `Appuntamento in negozio ${fmtWhen(slot.startsAt)} per ${i.modello}.` },
        summary: 'riepilogo inviato',
      };
    }
    const pending = conv.state.pendingBooking;
    const said = t.buttonId === 'booking_confirm' || AFFIRMATIVE.test(t.customerText);
    if (!pending || pending.slotId !== i.slot_id || !said) {
      return { result: { prenotato: false, errore: 'Serve la conferma esplicita del cliente sul riepilogo.' }, summary: 'conferma mancante', outcome: 'denied' };
    }
    const bookingId = uuid();
    const res = await ctx.gestionale.createBooking({
      bookingId,
      customerId: `agent:${contact.id}`,
      customerName: i.nome,
      deviceId: 'agent',
      deviceModel: i.modello,
      locationId: loc.id,
      serviceMode: 'in_store',
      slotId: slot.id,
      problemCategory: i.problema,
      problemDescription: 'Prenotazione dalla chat (agente clienti)',
    });
    const reserved = i.sku ? await ctx.agentBackend.reservePart(i.sku, res.ref) : false;
    const code = bookingCode();
    const now = nowIso(ctx);
    await ctx.store.table('agent_bookings').insert({
      id: bookingId,
      conversation_id: conv.id,
      contact_id: contact.id,
      code_hash: sha256(code),
      gestionale_ref: res.ref,
      slot_id: slot.id,
      starts_at: res.startsAt,
      ends_at: res.endsAt,
      device_model: i.modello,
      problem: i.problema,
      sku: i.sku,
      part_reserved: reserved,
      status: 'confirmed',
      cancel_reason: null,
      reminder_sent_at: null,
      demo: ctx.gestionale.name === 'demo',
      created_at: now,
      updated_at: now,
    });
    await setState(ctx, conv, { pendingBooking: null });
    await audit(ctx, { actorKind: 'system', action: 'agent.booking.create', entity: 'agent_booking', entityId: bookingId });
    const when = new Date(res.startsAt);
    await enqueueOut(ctx, conv, {
      kind: 'template',
      author: 'system',
      template: {
        name: 'conferma_appuntamento',
        params: [
          i.nome,
          when.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Rome' }),
          when.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }),
          i.modello,
        ],
      },
    });
    return {
      result: { prenotato: true, codice: code, quando: fmtWhen(res.startsAt), ricambio_bloccato: reserved },
      summary: `prenotato${reserved ? ', ricambio bloccato' : ''}`,
    };
  },
});

const spostaPrenotazione = tool({
  name: 'sposta_prenotazione',
  description: 'Sposta o annulla un appuntamento. Serve il codice prenotazione; dalla chat sito anche il telefono. Chiedi conferma prima di annullare.',
  input: z.strictObject({
    codice: z.string().min(4).max(20),
    telefono: z.string().max(30).nullable(),
    nuovo_slot_id: z.string().max(200).nullable(),
    annulla: z.boolean(),
    motivo: z.string().max(200).nullable(),
  }),
  async run(t, i) {
    const { ctx, conv, contact } = t;
    if (codesBlocked(t)) return { result: { messaggio: 'Troppi tentativi: ti passo a una persona.' }, summary: 'bloccato', outcome: 'denied' };
    const b = await ctx.store.table('agent_bookings').findOne({ code_hash: sha256(i.codice.toUpperCase()), status: 'confirmed' });
    let owner = !!b && b.contact_id === contact.id;
    if (b && !owner && i.telefono) {
      const other = await ctx.store.table('agent_contacts').get(b.contact_id);
      owner = !!other?.phone_enc && normalizePhone(ctx.cipher.decrypt(other.phone_enc)) === normalizePhone(i.telefono);
    }
    if (!b || !owner) {
      const a = await codeAttempt(t, false);
      return { result: { messaggio: a.blocked ? 'Codice non valido per la terza volta: ti passo a una persona.' : `Non trovo una prenotazione con questi dati. Tentativi rimasti: ${a.left}.` }, summary: 'non trovata', outcome: 'denied' };
    }
    await codeAttempt(t, true);
    if (i.annulla) {
      await ctx.gestionale.cancelBooking(b.gestionale_ref, i.motivo ?? 'Annullata dal cliente in chat');
      if (b.sku && b.part_reserved) await ctx.agentBackend.releasePart(b.sku, b.gestionale_ref);
      // Mai cancellata: resta con stato, motivo e data.
      await ctx.store.table('agent_bookings').update(b.id, { status: 'cancelled', cancel_reason: (i.motivo ?? 'annullata dal cliente').slice(0, 200), updated_at: nowIso(ctx) });
      await audit(ctx, { actorKind: 'system', action: 'agent.booking.cancel', entity: 'agent_booking', entityId: b.id });
      return { result: { messaggio: 'Appuntamento annullato.' }, summary: 'annullata' };
    }
    if (!i.nuovo_slot_id) return { result: { messaggio: 'Indica il nuovo orario scelto tra quelli di slot_disponibili.' }, summary: 'slot mancante', outcome: 'denied' };
    const { slots } = await freeSlots(ctx, 14);
    const slot = slots.find((s) => s.id === i.nuovo_slot_id);
    if (!slot) return { result: { messaggio: 'Orario non disponibile.' }, summary: 'slot non valido', outcome: 'denied' };
    const res = await ctx.gestionale.rescheduleBooking(b.gestionale_ref, slot.id);
    await ctx.store.table('agent_bookings').update(b.id, { slot_id: slot.id, starts_at: res.startsAt, ends_at: res.endsAt, reminder_sent_at: null, updated_at: nowIso(ctx) });
    await audit(ctx, { actorKind: 'system', action: 'agent.booking.move', entity: 'agent_booking', entityId: b.id });
    return { result: { messaggio: `Appuntamento spostato a ${fmtWhen(res.startsAt)}.` }, summary: 'spostata' };
  },
});

const statoRiparazione = tool({
  name: 'stato_riparazione',
  description:
    'Stato di una riparazione. Servono SEMPRE codice ritiro (sulla ricevuta) e numero di telefono lasciato in negozio. Massimo 3 tentativi, poi passa a una persona. Mai cercare per nome.',
  input: z.strictObject({ codice: z.string().min(4).max(20), telefono: z.string().min(6).max(30) }),
  async run(t, i) {
    if (codesBlocked(t)) return { result: { trovata: false, messaggio: 'Troppi tentativi: ti passo a una persona del negozio.' }, summary: 'bloccato', outcome: 'denied' };
    const r = await t.ctx.agentBackend.repairByCode(i.codice, i.telefono);
    const a = await codeAttempt(t, !!r);
    if (!r) {
      return {
        result: {
          trovata: false,
          messaggio: a.blocked
            ? 'I dati non corrispondono per la terza volta: ti passo a una persona del negozio.'
            : `Non trovo una riparazione con questo codice e questo telefono. Tentativi rimasti: ${a.left}.`,
        },
        summary: a.blocked ? 'terzo tentativo errato' : 'non trovata',
        outcome: 'denied',
      };
    }
    return { result: { trovata: true, dispositivo: r.device, stato: r.label, descrizione: r.description }, summary: `stato ${r.status}` };
  },
});

const creaTicket = tool({
  name: 'crea_ticket',
  description: 'Apre una richiesta per il negozio (reclamo, preventivo fuori listino, richiesta particolare). Riassumi senza dati sensibili.',
  input: z.strictObject({
    tipo: z.enum(['richiesta', 'reclamo', 'preventivo_fuori_listino', 'altro']),
    riepilogo: z.string().min(5).max(400),
  }),
  async run({ ctx, conv }, i) {
    await setState(ctx, conv, { ticket: { kind: i.tipo, summary: i.riepilogo, at: nowIso(ctx) } });
    await note(ctx, conv.id, `Ticket (${i.tipo}): ${i.riepilogo}`);
    await audit(ctx, { actorKind: 'system', action: 'agent.ticket', entity: 'agent_conversation', entityId: conv.id, meta: { tipo: i.tipo } });
    return { result: { messaggio: 'Richiesta registrata: il negozio la vede in console.' }, summary: i.tipo };
  },
});

const passaAUmano = tool({
  name: 'passa_a_umano',
  description:
    'Passa la chat a una persona del negozio e ferma l’assistente. Usala per: richiesta esplicita, cliente arrabbiato, sconto insistito, dati sensibili, prezzo fuori listino, diagnosi incerta.',
  input: z.strictObject({ motivo: z.string().min(3).max(200), urgenza: z.enum(['bassa', 'media', 'alta']) }),
  async run({ ctx, conv }, i) {
    await handoff(ctx, conv, `${i.motivo} (urgenza ${i.urgenza})`, { tellCustomer: false });
    return { result: { messaggio: 'Fatto: dì al cliente che gli risponde una persona del negozio appena possibile.' }, summary: i.urgenza };
  },
});

export const TOOLS = [cercaPrezzo, verificaMagazzino, slotDisponibili, creaPrenotazione, spostaPrenotazione, statoRiparazione, creaTicket, passaAUmano] as const;

/**
 * Schema JSON per l'API: solo le parole chiave sicure per gli strumenti `strict`.
 * Lunghezze e limiti numerici restano nella validazione zod di `runTool`.
 */
function toolSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toolSchema);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (['$schema', 'minLength', 'maxLength', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'pattern', 'format'].includes(k)) continue;
    out[k] = k === 'properties' ? Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([p, d]) => [p, toolSchema(d)])) : toolSchema(v);
  }
  return out;
}

export const TOOL_DEFS: AgentToolDef[] = TOOLS.map((t) => ({
  name: t.name,
  description: t.description,
  input_schema: toolSchema(z.toJSONSchema(t.input)) as Record<string, unknown>,
}));

/** Esegue uno strumento chiesto dal modello: validazione, permessi, audit. */
export async function runTool(t: ToolCtx, name: string, rawInput: Record<string, unknown>): Promise<Record<string, unknown>> {
  const spec = TOOLS.find((x) => x.name === name);
  const started = Date.now();
  if (!spec) {
    await logTool(t.ctx, t.conv.id, { tool: name.slice(0, 40), input: {}, outcome: 'denied', summary: 'strumento inesistente', durationMs: 0 });
    return { errore: 'Strumento non disponibile' };
  }
  const parsed = spec.input.safeParse(rawInput);
  const auditInput = redactForAudit(rawInput);
  if (!parsed.success) {
    await logTool(t.ctx, t.conv.id, { tool: name, input: auditInput, outcome: 'denied', summary: 'input non valido', durationMs: 0 });
    return { errore: 'Input non valido', dettagli: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).slice(0, 5) };
  }
  try {
    const out = await (spec.run as (t: ToolCtx, i: unknown) => ReturnType<ToolSpec<z.ZodObject>['run']>)(t, parsed.data);
    await logTool(t.ctx, t.conv.id, { tool: name, input: auditInput, outcome: out.outcome ?? 'ok', summary: out.summary, durationMs: Date.now() - started });
    return out.result;
  } catch (err) {
    t.ctx.log.warn('Agente: strumento non riuscito', { tool: name, conversationId: t.conv.id, error: String(err).slice(0, 200) });
    await logTool(t.ctx, t.conv.id, { tool: name, input: auditInput, outcome: 'error', summary: 'errore interno', durationMs: Date.now() - started });
    return { errore: 'Operazione non riuscita: proponi di passare a una persona.' };
  }
}
