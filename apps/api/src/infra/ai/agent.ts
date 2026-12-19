import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { PROBLEM_CATEGORIES } from '@bottega/shared';
import { z } from 'zod';

/**
 * Porta del modello per l'agente clienti. Il loop con gli strumenti è nel
 * dominio (`domain/agent/brain.ts`): qui c'è un solo passo alla volta, così
 * ogni chiamata a strumento passa dai nostri controlli e dall'audit.
 */

export const AgentReplySchema = z.object({
  reply: z.string().describe('Testo per il cliente, in italiano, breve (max 700 caratteri). Mai prezzi o tempi che non arrivano dagli strumenti.'),
  buttons: z
    .array(z.object({ id: z.string(), title: z.string().describe('max 20 caratteri') }))
    .describe('0-3 risposte rapide; per gli slot usa id "slot:<slot_id>"'),
  intent: z.enum(['saluto', 'faq', 'diagnosi', 'preventivo', 'prenotazione', 'stato', 'altro']),
  device: z
    .object({ category: z.enum(['iphone', 'ipad', 'mac']), model: z.string() })
    .nullable()
    .describe('dispositivo del cliente se noto, altrimenti null'),
  problem: z.enum(PROBLEM_CATEGORIES).nullable(),
  diagnosis: z
    .object({
      causes: z.array(z.object({ title: z.string(), confidence: z.number().describe('0-1') })).describe('1-3 cause, la più probabile per prima'),
      urgency: z.enum(['bassa', 'media', 'alta']),
      next_step: z.string(),
    })
    .nullable()
    .describe('solo quando proponi cause probabili'),
  needs_deep_model: z.boolean().describe('true se il caso è complesso o ambiguo e serve un modello più capace'),
});
export type AgentReply = z.infer<typeof AgentReplySchema>;

export interface AgentToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface AgentUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export interface AgentToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export type AgentStep =
  | { kind: 'tools'; calls: AgentToolCall[]; content: Anthropic.ContentBlockParam[]; usage: AgentUsage }
  | { kind: 'reply'; reply: AgentReply; usage: AgentUsage };

export interface AgentStepInput {
  deep: boolean;
  system: string;
  messages: Anthropic.MessageParam[];
  tools: AgentToolDef[];
}

export interface AgentModel {
  readonly simulated: boolean;
  step(input: AgentStepInput): Promise<AgentStep>;
}

/** Prezzi in dollari per milione di token (input, output). */
const PRICES: Record<string, [number, number]> = {
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
  'claude-opus-5': [5, 25],
  'claude-opus-4-8': [5, 25],
};

/** Costo in milionesimi di dollaro. Modello sconosciuto: prezzo Opus, per stare larghi. */
export function costMicros(u: Pick<AgentUsage, 'model' | 'inputTokens' | 'outputTokens'>): number {
  const [i, o] = PRICES[u.model] ?? PRICES['claude-opus-5-5']!;
  return Math.round(u.inputTokens * i + u.outputTokens * o);
}

/**
 * Claude, solo lato server.
 * - Modello economico (Haiku 5.5): ragionamento esteso spento, effort low.
 * - Modello superiore (Opus 5.5): il ragionamento non si spegne, effort medium;
 *   in caso di rifiuto del filtro di sicurezza l'API riprova su un modello di riserva.
 * Strumenti con schema rigido (`strict`), scelta `auto`; risposta finale JSON validata con zod.
 */
export class ClaudeAgentModel implements AgentModel {
  readonly simulated = false;
  private readonly client: Anthropic;

  constructor(apiKey: string, private readonly models: { fast: string; deep: string }) {
    this.client = new Anthropic({ apiKey, timeout: 45_000, maxRetries: 2 });
  }

  async step(input: AgentStepInput): Promise<AgentStep> {
    const t0 = Date.now();
    const tools = input.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema as Anthropic.Tool.InputSchema, strict: true }));
    let res: {
      model: string;
      stop_reason: string | null;
      content: unknown[];
      usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };
      parsed_output?: AgentReply | null;
    };
    if (input.deep) {
      res = (await this.client.beta.messages.parse({
        model: this.models.deep,
        max_tokens: 8000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: input.system,
        tools,
        tool_choice: { type: 'auto' },
        output_config: { format: betaZodOutputFormat(AgentReplySchema), effort: 'medium' },
        messages: input.messages as Anthropic.Beta.BetaMessageParam[],
      })) as unknown as typeof res;
    } else {
      res = (await this.client.messages.parse({
        model: this.models.fast,
        max_tokens: 2048,
        thinking: { type: 'disabled' },
        system: input.system,
        tools,
        tool_choice: { type: 'auto' },
        output_config: { format: zodOutputFormat(AgentReplySchema), effort: 'low' },
        messages: input.messages,
      })) as unknown as typeof res;
    }
    const usage: AgentUsage = {
      model: res.model,
      inputTokens: res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0),
      outputTokens: res.usage.output_tokens,
      latencyMs: Date.now() - t0,
    };
    if (res.stop_reason === 'refusal') throw new Error('Risposta rifiutata dal modello');
    if (res.stop_reason === 'tool_use') {
      const calls = (res.content as { type: string; id?: string; name?: string; input?: unknown }[])
        .filter((b) => b.type === 'tool_use')
        .map((b) => ({ id: b.id!, name: b.name!, input: (b.input ?? {}) as Record<string, unknown> }));
      return { kind: 'tools', calls, content: res.content as Anthropic.ContentBlockParam[], usage };
    }
    if (!res.parsed_output) throw new Error(`Risposta non valida (${res.stop_reason})`);
    return { kind: 'reply', reply: AgentReplySchema.parse(res.parsed_output), usage };
  }
}

/* ------------------------------------------------------------------ */

type Block = { type: string; text?: string; tool_use_id?: string; content?: unknown; name?: string; id?: string; input?: unknown };

const blocks = (m: Anthropic.MessageParam | undefined): Block[] =>
  !m ? [] : typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : (m.content as Block[]);

const empty = (reply: string, extra: Partial<AgentReply> = {}): AgentReply => ({
  reply,
  buttons: [],
  intent: 'altro',
  device: null,
  problem: null,
  diagnosis: null,
  needs_deep_model: false,
  ...extra,
});

/**
 * Motore DEMO senza rete: segue un copione a regole per provare tutto il
 * percorso (strumenti, controlli, prenotazione) nei test e nell'anteprima.
 * Non è intelligente: serve a verificare il codice intorno al modello.
 */
export class DemoAgentModel implements AgentModel {
  readonly simulated = true;
  private n = 0;

  async step(input: AgentStepInput): Promise<AgentStep> {
    const usage: AgentUsage = { model: 'demo', inputTokens: 0, outputTokens: 0, latencyMs: 0 };
    const call = (name: string, args: Record<string, unknown>): AgentStep => {
      const id = `toolu_demo_${++this.n}`;
      return { kind: 'tools', calls: [{ id, name, input: args }], content: [{ type: 'tool_use', id, name, input: args }], usage };
    };
    const reply = (r: AgentReply): AgentStep => ({ kind: 'reply', reply: r, usage });

    // Ultimo messaggio del cliente (blocchi testo) e risultati degli strumenti di questo turno.
    let iCustomer = input.messages.length - 1;
    while (iCustomer >= 0 && blocks(input.messages[iCustomer]).some((b) => b.type === 'tool_result' || b.type === 'tool_use')) iCustomer--;
    const customerBlocks = blocks(input.messages[iCustomer]);
    const ctxBlock = customerBlocks.find((b) => b.text?.startsWith('CONTESTO'))?.text ?? 'CONTESTO {}';
    const context = JSON.parse(ctxBlock.slice(ctxBlock.indexOf('{'))) as {
      dispositivo?: { category: 'iphone' | 'ipad' | 'mac'; model: string } | null;
      problema?: string | null;
      prenotazione_in_attesa?: { slotId: string; deviceModel: string; problem: string; sku: string | null; name: string } | null;
      pulsante?: string | null;
      nome?: string | null;
    };
    const raw = customerBlocks.find((b) => b.text?.startsWith('<messaggio_cliente>'))?.text ?? '';
    const text = raw.replace(/<\/?messaggio_cliente>/g, '').trim();
    const low = text.toLowerCase();
    const results: { name: string; data: Record<string, unknown> }[] = [];
    for (let i = iCustomer + 1; i < input.messages.length; i++) {
      for (const b of blocks(input.messages[i])) {
        if (b.type !== 'tool_result') continue;
        const use = blocks(input.messages[i - 1]).find((u) => u.type === 'tool_use' && u.id === b.tool_use_id);
        const body = typeof b.content === 'string' ? b.content : ((b.content as Block[] | undefined)?.[0]?.text ?? '{}');
        results.push({ name: use?.name ?? '?', data: JSON.parse(body) as Record<string, unknown> });
      }
    }

    const device = context.dispositivo ?? detectDevice(text);
    const problem = (context.problema as AgentReply['problem']) ?? detectProblem(low);

    /* ---- dopo gli strumenti: compone la risposta ---- */
    const last = results.at(-1);
    if (last) {
      switch (last.name) {
        case 'cerca_prezzo': {
          const opts = (last.data.opzioni as { sku: string }[] | undefined) ?? [];
          if (!last.data.trovato || opts.length === 0) {
            return call('passa_a_umano', { motivo: 'prezzo fuori listino', urgenza: 'bassa' });
          }
          return call('verifica_magazzino', { sku: opts[0]!.sku });
        }
        case 'verifica_magazzino': {
          const price = results.find((r) => r.name === 'cerca_prezzo')!.data;
          const opts = price.opzioni as { intervento: string; livello: string | null; prezzo_euro: string; garanzia_mesi: number; avviso: string | null }[];
          const lines = opts.map((o) => `• ${o.intervento}${o.livello ? ` ${o.livello}` : ''}: ${o.prezzo_euro} (garanzia ${o.garanzia_mesi} mesi)${o.avviso ? `\n  ${o.avviso}` : ''}`);
          const student = /student/.test(low) ? '\nCon tessera studentesca valida hai il 15% di sconto (non cumulabile con altre promozioni).' : '';
          return reply(
            empty(
              `Dal listino ${price.demo ? 'DEMO ' : ''}per ${device?.model ?? 'il tuo dispositivo'}:\n${lines.join('\n')}\n${String(last.data.nota)}${student}\nVuoi prenotare un appuntamento?`,
              { intent: 'preventivo', device, problem, buttons: [{ id: 'prenota', title: 'Prenota' }] },
            ),
          );
        }
        case 'slot_disponibili': {
          const slots = (last.data.slot as { slot_id: string; quando: string }[] | undefined) ?? [];
          if (slots.length === 0) return reply(empty('Non vedo orari liberi nei prossimi giorni: ti passo a una persona del negozio.', { intent: 'prenotazione' }));
          return reply(
            empty('Ecco i primi orari liberi in negozio. Quale preferisci?', {
              intent: 'prenotazione',
              device,
              problem,
              buttons: slots.slice(0, 3).map((s) => ({ id: `slot:${s.slot_id}`, title: s.quando.slice(0, 20) })),
            }),
          );
        }
        case 'crea_prenotazione': {
          if (last.data.serve_conferma) {
            return reply(empty(`${String(last.data.riepilogo)}\nConfermi?`, { intent: 'prenotazione', device, problem, buttons: [{ id: 'booking_confirm', title: 'Confermo' }] }));
          }
          if (last.data.prenotato) {
            return reply(
              empty(
                `Fatto! Appuntamento confermato per ${String(last.data.quando)}. Codice prenotazione: ${String(last.data.codice)} (serve per spostarlo o annullarlo).${last.data.ricambio_bloccato ? ' Il ricambio è stato messo da parte per te.' : ''}`,
                { intent: 'prenotazione', device, problem },
              ),
            );
          }
          return reply(empty(String(last.data.errore ?? 'Non sono riuscito a prenotare.'), { intent: 'prenotazione' }));
        }
        case 'stato_riparazione': {
          if (last.data.trovata) {
            return reply(empty(`La riparazione del tuo ${String(last.data.dispositivo)} è: ${String(last.data.stato)}. ${String(last.data.descrizione)}`, { intent: 'stato' }));
          }
          return reply(empty(String(last.data.messaggio ?? 'Non trovo una riparazione con questi dati.'), { intent: 'stato' }));
        }
        case 'sposta_prenotazione':
          return reply(empty(String(last.data.messaggio ?? 'Fatto.'), { intent: 'prenotazione' }));
        default:
          return reply(empty(String(last.data.messaggio ?? 'Ti passo a una persona del negozio.'), { intent: 'altro' }));
      }
    }

    /* ---- messaggio del cliente: decide il prossimo passo ---- */
    const code = /\b(DEMO\d{4}|[A-HJ-NP-Z2-9]{8})\b/.exec(text)?.[1];
    const phone = /(\+?\d[\d .-]{7,16}\d)/.exec(text)?.[1];
    if (/stato|a che punto|codice ritiro|è pronto|e' pronto/.test(low)) {
      if (code && phone) return call('stato_riparazione', { codice: code, telefono: phone });
      return reply(empty('Per vedere lo stato mi servono il codice ritiro (sulla ricevuta) e il numero di telefono lasciato in negozio.', { intent: 'stato' }));
    }
    if (/annull/.test(low) && code) {
      return call('sposta_prenotazione', { codice: code, telefono: phone ?? null, nuovo_slot_id: null, annulla: true, motivo: 'richiesta del cliente in chat' });
    }
        if (context.pulsante?.startsWith('slot:')) {
      return call('crea_prenotazione', {
        slot_id: context.pulsante.slice(5),
        nome: context.nome ?? 'Cliente',
        modello: device?.model ?? 'dispositivo',
        problema: problem ?? 'other',
        sku: null,
        confermato: false,
      });
    }
    if (context.prenotazione_in_attesa && (context.pulsante === 'booking_confirm' || /^(s[iì]|confermo|ok|va bene)/.test(low))) {
      const p = context.prenotazione_in_attesa;
      return call('crea_prenotazione', { slot_id: p.slotId, nome: p.name, modello: p.deviceModel, problema: p.problem, sku: p.sku, confermato: true });
    }
    if (context.pulsante === 'prenota' || /prenot|appuntamento/.test(low)) return call('slot_disponibili', { giorni: 7 });
    if (/cost|prezzo|preventivo|quanto/.test(low) && device && problem) {
      return call('cerca_prezzo', { categoria: device.category, modello: device.model, problema: problem });
    }
    if (/orari|dove siete|indirizzo|parcheggio/.test(low)) {
      return reply(empty('Questa informazione non ce l’ho ancora confermata: chiedo al negozio e ti facciamo sapere.', { intent: 'faq' }));
    }
    if (problem) {
      if (/provat|cavo|polvere|pulit/.test(low)) {
        return reply(
          empty(
            'Dalle risposte, le cause più probabili sono:\n1. Connettore di ricarica sporco o ossidato\n2. Connettore di ricarica danneggiato\n3. Batteria o circuito di ricarica\nNon pulire la porta con oggetti metallici. Ti preparo il preventivo dal listino?',
            {
              intent: 'diagnosi',
              device,
              problem,
              diagnosis: {
                causes: [
                  { title: 'Connettore sporco o ossidato', confidence: 0.6 },
                  { title: 'Connettore danneggiato', confidence: 0.3 },
                  { title: 'Batteria o circuito di ricarica', confidence: 0.1 },
                ],
                urgency: 'media',
                next_step: 'preventivo e appuntamento in negozio',
              },
              buttons: [{ id: 'preventivo', title: 'Preventivo' }],
            },
          ),
        );
      }
      return reply(
        empty(
          `Capito${device ? `, ${device.model}` : ''}. Due prove veloci:\n1. Hai provato un altro cavo e un altro alimentatore?\n2. Guardando nella porta di ricarica con una luce, vedi polvere o pelucchi?\nDimmi cosa noti.`,
          { intent: 'diagnosi', device, problem },
        ),
      );
    }
    return reply(empty('Dimmi pure: che dispositivo hai (iPhone, iPad o Mac) e che problema noti?', { intent: 'saluto', device }));
  }
}

function detectDevice(text: string): AgentReply['device'] {
  const m = /\b(iphone|ipad|macbook(?:\s+(?:air|pro))?|imac|mac\s*mini|mac)\b(\s+(?:\d{1,2}|se|xr|xs|x)(?:\s+(?:pro|max|mini|plus|air))*)?/i.exec(text);
  if (!m) return null;
  const kind = m[1]!.toLowerCase();
  const category = kind.startsWith('iphone') ? 'iphone' : kind.startsWith('ipad') ? 'ipad' : 'mac';
  const model = `${m[1]![0]!.toLowerCase()}${m[1]!.slice(1)}${m[2] ?? ''}`.replace(/^iphone/i, 'iPhone').replace(/^ipad/i, 'iPad').replace(/^macbook/i, 'MacBook').trim();
  return { category, model };
}

function detectProblem(low: string): AgentReply['problem'] {
  if (/non carica|ricaric|caricator/.test(low)) return 'charging';
  if (/batteri/.test(low)) return 'battery';
  if (/schermo|display|vetro/.test(low)) return 'screen';
  if (/fotocamera|camera/.test(low)) return 'camera';
  return null;
}
