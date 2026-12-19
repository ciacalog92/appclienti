import { describe, expect, it } from 'vitest';
import { HOUR, MINUTE } from '../src/lib/time';
import { signMetaBody } from '../src/infra/whatsapp/signature';
import { MemoryWhatsApp } from '../src/infra/whatsapp/memory';
import type { AgentModel, AgentStep } from '../src/infra/ai/agent';
import { TABLE_NAMES } from '../src/infra/store/schema';
import { setup, type TestEnv } from './helpers';

/**
 * Agente clienti WhatsApp + chat sito, Fase 1: solo dati DEMO e numero di
 * test. I telefoni usati qui sono volutamente inesistenti (+39 000…).
 */

const WA_SECRET = 'test-whatsapp-app-secret-0123456789abcdef';
const VERIFY = 'test-verify-token-0123456789';
const PHONE_ID = '100000000000001';
const CUSTOMER = '390000000099';
const OTHER = '390000000077';

const AGENT_ENV = {
  AGENT_ENABLED: 'true',
  WHATSAPP_APP_SECRET: WA_SECRET,
  WHATSAPP_VERIFY_TOKEN: VERIFY,
  WHATSAPP_PHONE_NUMBER_ID: PHONE_ID,
  WHATSAPP_TEST_RECIPIENTS: CUSTOMER,
  AGENT_ADMIN_EMAILS: 'demo@bottegatech.example',
  AGENT_STAFF_EMAILS: 'marco@bottegatech.example',
};

let seq = 0;

type WaMsg = Record<string, unknown>;

function waText(text: string, from = CUSTOMER, id = `wamid.TEST${++seq}`): WaMsg {
  return { from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } };
}

function waButton(buttonId: string, title: string, from = CUSTOMER): WaMsg {
  return { from, id: `wamid.TEST${++seq}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: buttonId, title } } };
}

function envelope(messages: WaMsg[], phoneId = PHONE_ID) {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '15550000000', phone_number_id: phoneId },
              contacts: messages.map((m) => ({ wa_id: m.from, profile: { name: 'Cliente Test' } })),
              messages,
            },
          },
        ],
      },
    ],
  };
}

async function post(env: TestEnv, payload: unknown, opts: { secret?: string | null } = {}) {
  const raw = JSON.stringify(payload);
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (opts.secret !== null) headers['x-hub-signature-256'] = signMetaBody(opts.secret ?? WA_SECRET, raw);
  const res = await env.app.request('/v1/agent/whatsapp/webhook', { method: 'POST', headers, body: raw });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function say(env: TestEnv, m: WaMsg) {
  const res = await post(env, envelope([m]));
  expect(res.status).toBe(200);
  // Il cliente scrive nel tempo: ogni messaggio un minuto dopo il precedente.
  env.clock.advance(MINUTE);
  return res;
}

const wa = (env: TestEnv) => env.ctx.whatsapp as MemoryWhatsApp;
const lastSent = (env: TestEnv) => wa(env).sent.at(-1)!;

async function conversation(env: TestEnv) {
  const rows = await env.store.table('agent_conversations').findMany({}, { orderBy: 'created_at', desc: true, limit: 1 });
  return rows[0]!;
}

async function agentEnv(extra: Record<string, string> = {}) {
  return setup({ env: { ...AGENT_ENV, ...extra } });
}

async function consent(env: TestEnv, from = CUSTOMER) {
  await say(env, waText('Ciao', from));
  await say(env, waButton('consent_service_yes', 'Accetto', from));
}

describe('webhook WhatsApp', () => {
  it('spento di default: nessuna rotta dell’agente', async () => {
    const env = await setup();
    const res = await env.app.request('/v1/agent/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=x&hub.challenge=1');
    expect(res.status).toBe(404);
  });

  it('verifica del webhook con il verify token', async () => {
    const env = await agentEnv();
    const ok = await env.app.request(`/v1/agent/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=12345`);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe('12345');
    const bad = await env.app.request('/v1/agent/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=sbagliato&hub.challenge=12345');
    expect(bad.status).toBe(401);
  });

  it('rifiuta richieste senza firma o con firma sbagliata e non salva nulla', async () => {
    const env = await agentEnv();
    expect((await post(env, envelope([waText('ciao')]), { secret: null })).status).toBe(401);
    expect((await post(env, envelope([waText('ciao')]), { secret: 'altro-segreto-0123456789abcdef' })).status).toBe(401);
    expect(await env.store.table('agent_inbound_events').count()).toBe(0);
    expect(await env.store.table('agent_messages').count()).toBe(0);
  });

  it('idempotenza: lo stesso messaggio ripetuto da Meta viene elaborato una volta', async () => {
    const env = await agentEnv();
    const m = waText('Ciao');
    const first = await post(env, envelope([m]));
    const second = await post(env, envelope([m]));
    expect(first.body).toEqual({ received: 1, duplicates: 0 });
    expect(second.body).toEqual({ received: 0, duplicates: 1 });
    expect(await env.store.table('agent_messages').count({ direction: 'in' })).toBe(1);
    expect(wa(env).sent.length).toBe(1);
  });

  it('ignora eventi di un altro numero dello stesso account', async () => {
    const env = await agentEnv();
    const res = await post(env, envelope([waText('ciao')], '999999'));
    expect(res.body).toEqual({ received: 0, duplicates: 0 });
  });

  it('coda: un evento fallito resta in coda e il job lo riprova', async () => {
    const env = await agentEnv();
    await consent(env);
    // Guasto temporaneo alla lettura del payload: l'evento resta in coda.
    const decrypt = env.ctx.cipher.decrypt;
    let fail = true;
    env.ctx.cipher.decrypt = (p: string) => {
      if (fail) {
        fail = false;
        throw new Error('guasto temporaneo');
      }
      return decrypt(p);
    };
    await say(env, waText('Il mio iPhone 13 non carica'));
    const ev = (await env.store.table('agent_inbound_events').findMany({}, { orderBy: 'created_at', desc: true, limit: 1 }))[0]!;
    expect(ev.status).toBe('new');
    expect(ev.attempts).toBe(1);
    env.clock.advance(5 * MINUTE);
    const jobs = await env.call('POST', '/v1/internal/jobs/run', { headers: { 'x-internal-secret': 'test-internal-jobs-secret-0123456789' } });
    expect(jobs.body.agent.inbound.done).toBe(1);
    expect((await env.store.table('agent_inbound_events').get(ev.id))!.status).toBe('done');
    expect(lastSent(env).text).toMatch(/altro cavo/);
  });
});

describe('conversazione completa (criteri di accettazione)', () => {
  it('diagnosi iPhone non carica → preventivo dal listino demo → prenotazione slot', async () => {
    const env = await agentEnv();

    // Primo messaggio: dichiarazione (negozio indipendente, non centro autorizzato Apple) + consenso.
    await say(env, waText('Ciao, il mio iPhone 13 non carica'));
    expect(lastSent(env).kind).toBe('buttons');
    expect(lastSent(env).text).toMatch(/negozio indipendente/);
    expect(lastSent(env).text).toMatch(/Non siamo un centro autorizzato Apple/);
    expect(lastSent(env).to).toBe(CUSTOMER);
    await say(env, waButton('consent_service_yes', 'Accetto'));
    const contact = (await env.store.table('agent_contacts').findMany())[0]!;
    expect((await env.store.table('agent_consents').findMany({ contact_id: contact.id }))[0]).toMatchObject({ kind: 'service', granted: true });

    // Diagnosi guidata: domande mirate, poi cause con confidenza.
    await say(env, waText('Il mio iPhone 13 non carica'));
    expect(lastSent(env).text).toMatch(/altro cavo/);
    await say(env, waText('Ho provato un altro cavo, niente. Nella porta c’è polvere'));
    expect(lastSent(env).text).toMatch(/Connettore di ricarica sporco/);
    let conv = await conversation(env);
    expect(conv.state.device).toEqual({ category: 'iphone', model: 'iPhone 13' });
    expect(conv.state.problem).toBe('charging');

    // Preventivo: solo dal listino (demo), con sconto studenti.
    await say(env, waText('Quanto costa? Sono studente'));
    const quote = lastSent(env).text!;
    expect(quote).toMatch(/listino DEMO/);
    expect(quote).toMatch(/79,00/);
    expect(quote).toMatch(/15%/);
    const tools = await env.store.table('agent_tool_calls').findMany({ conversation_id: conv.id }, { orderBy: 'created_at' });
    expect(tools.map((t) => t.tool)).toEqual(['cerca_prezzo', 'verifica_magazzino']);

    // Prenotazione: slot reali dal gestionale (demo), riepilogo, conferma esplicita.
    await say(env, waText('Vorrei prenotare'));
    const slots = lastSent(env).buttons!;
    expect(slots.length).toBeGreaterThan(0);
    expect(slots[0]!.id).toMatch(/^slot:/);
    await say(env, waButton(slots[0]!.id, slots[0]!.title));
    expect(lastSent(env).text).toMatch(/Confermi\?/);
    expect(await env.store.table('agent_bookings').count()).toBe(0);
    await say(env, waButton('booking_confirm', 'Confermo'));
    const booking = (await env.store.table('agent_bookings').findMany())[0]!;
    expect(booking).toMatchObject({ status: 'confirmed', slot_id: slots[0]!.id.slice(5), device_model: 'iPhone 13', demo: true });
    expect(lastSent(env).text).toMatch(/Appuntamento confermato/);
    const code = /Codice prenotazione: ([A-Z0-9]{8})/.exec(lastSent(env).text!)![1]!;
    expect(booking.code_hash).not.toContain(code);
    // Il codice arriva al cliente ma non resta in chiaro nella conversazione salvata.
    const stored = await env.store.table('agent_messages').findMany({ conversation_id: conv.id });
    expect(stored.some((m) => m.text.includes(code))).toBe(false);
    // Template di conferma: non ancora approvato da Meta → simulato.
    const tpl = await env.store.table('agent_outbox').findOne({ template_name: 'conferma_appuntamento' });
    expect(tpl!.status).toBe('simulated');
    // Tutti i messaggi sono andati solo al numero di test.
    expect(wa(env).sent.every((s) => s.to === CUSTOMER)).toBe(true);

    // Spostamento e annullo con il codice: l'appuntamento resta nello storico.
    await say(env, waText(`Annulla la prenotazione ${code}`));
    expect(lastSent(env).text).toMatch(/annullato/);
    const cancelled = (await env.store.table('agent_bookings').get(booking.id))!;
    expect(cancelled).toMatchObject({ status: 'cancelled', cancel_reason: 'richiesta del cliente in chat' });
    expect(env.gestionale.log.some((l) => l.kind === 'booking.cancel')).toBe(true);
    conv = await conversation(env);
    expect(conv.status).toBe('bot');
  });

  it('stato riparazione solo con codice + telefono; dopo 3 errori passa a una persona', async () => {
    const env = await agentEnv();
    await consent(env);
    await say(env, waText('Vorrei sapere lo stato, codice ritiro DEMO4821 telefono +39 000 000 0001'));
    expect(lastSent(env).text).toMatch(/In riparazione/);
    expect(lastSent(env).text).not.toMatch(/IMEI|seriale/i);

    // Solo nome: nessuna ricerca.
    await say(env, waText('A che punto è la riparazione di Mario Rossi?'));
    expect(lastSent(env).text).toMatch(/codice ritiro/);

    for (let i = 0; i < 3; i++) await say(env, waText(`stato codice ritiro DEMO999${i} telefono +39 000 000 0001`));
    const conv = await conversation(env);
    expect(conv.status).toBe('human');
    expect(conv.handoff_reason).toMatch(/tre codici errati/);
    const before = wa(env).sent.length;
    await say(env, waText('stato codice ritiro DEMO4821 telefono +39 000 000 0001'));
    expect(wa(env).sent.length).toBe(before);
  });

  it('passaggio a una persona su richiesta esplicita; poi l’agente tace', async () => {
    const env = await agentEnv();
    await consent(env);
    await say(env, waText('Voglio parlare con una persona'));
    expect(lastSent(env).text).toMatch(/persona del negozio/);
    expect((await conversation(env)).status).toBe('human');
    const before = wa(env).sent.length;
    await say(env, waText('ci sei?'));
    expect(wa(env).sent.length).toBe(before);
  });

  it('liquidi, batteria gonfia, fumo o calore: istruzioni di sicurezza e persona, niente diagnosis AI', async () => {
    const env = await agentEnv();
    let calls = 0;
    const model = env.ctx.agentModel;
    env.ctx.agentModel = { simulated: true, step: (i) => (calls++, model.step(i)) };
    await consent(env);
    await say(env, waText('La batteria del mio iPhone si è gonfiata e scotta'));
    expect(wa(env).sent.at(-1)!.text).toMatch(/non metterlo in carica/);
    expect((await conversation(env)).status).toBe('human');
    expect(calls).toBe(0);
  });

  it('sconto insistito e rabbia passano a una persona', async () => {
    const env = await agentEnv();
    await consent(env);
    await say(env, waText('Mi fate uno sconto?'));
    expect((await conversation(env)).status).toBe('bot');
    await say(env, waText('Dai, fammi un prezzo più basso'));
    expect((await conversation(env)).handoff_reason).toBe('sconto insistito');

    const env2 = await agentEnv();
    await consent(env2);
    await say(env2, waText('Siete dei truffatori'));
    expect((await conversation(env2)).handoff_reason).toBe('cliente arrabbiato');
  });
});

describe('finestra 24 ore e template', () => {
  it('fuori finestra: testo libero bloccato, template utility simulato finché Meta non lo approva', async () => {
    const env = await agentEnv();
    await consent(env);
    const conv = await conversation(env);
    env.clock.advance(25 * HOUR);
    const admin = await env.giulia();
    const sentBefore = wa(env).sent.length;

    const reply = await env.call('POST', `/v1/agent/console/conversations/${conv.id}/reply`, { token: admin, body: { text: 'Il tuo iPhone è pronto' } });
    expect(reply.body).toMatchObject({ status: 'blocked' });
    expect(reply.body.reason).toMatch(/fuori finestra/);

    const tpl = await env.call('POST', `/v1/agent/console/conversations/${conv.id}/template`, {
      token: admin,
      body: { name: 'riparazione_pronta', params: ['Cliente', 'iPhone 13'] },
    });
    expect(tpl.body).toMatchObject({ status: 'simulated' });
    expect(wa(env).sent.length).toBe(sentBefore);

    // Marketing: senza consenso dedicato non parte.
    const mkt = await env.call('POST', `/v1/agent/console/conversations/${conv.id}/template`, { token: admin, body: { name: 'offerte_negozio', params: ['Cliente'] } });
    expect(mkt.body).toMatchObject({ status: 'blocked' });
    expect(mkt.body.reason).toMatch(/consenso marketing/);
  });

  it('con template approvati il messaggio fuori finestra parte come template', async () => {
    const env = await agentEnv({ WHATSAPP_TEMPLATES_APPROVED: 'true' });
    await consent(env);
    const conv = await conversation(env);
    env.clock.advance(30 * HOUR);
    const res = await env.call('POST', `/v1/agent/console/conversations/${conv.id}/template`, {
      token: await env.giulia(),
      body: { name: 'promemoria_ritiro_24h', params: ['Cliente', 'MacBook Air'] },
    });
    expect(res.body).toMatchObject({ status: 'sent' });
    expect(lastSent(env)).toMatchObject({ kind: 'template', template: { name: 'promemoria_ritiro_24h', language: 'it', params: ['Cliente', 'MacBook Air'] } });
  });

  it('promemoria appuntamento automatico il giorno prima', async () => {
    const env = await agentEnv();
    await consent(env);
    await say(env, waText('Il mio iPhone 13 non carica, vorrei prenotare'));
    const slot = lastSent(env).buttons![0]!;
    await say(env, waButton(slot.id, slot.title));
    await say(env, waButton('booking_confirm', 'Confermo'));
    const b = (await env.store.table('agent_bookings').findMany())[0]!;
    env.clock.set(new Date(new Date(b.starts_at).getTime() - 24 * HOUR));
    const jobs = await env.call('POST', '/v1/internal/jobs/run', { headers: { 'x-internal-secret': 'test-internal-jobs-secret-0123456789' } });
    expect(jobs.body.agent?.reminders, JSON.stringify(jobs.body)).toBe(1);
    expect(await env.store.table('agent_outbox').findOne({ template_name: 'promemoria_appuntamento' })).toBeTruthy();
    expect((await env.store.table('agent_bookings').get(b.id))!.reminder_sent_at).not.toBeNull();
  });
});

describe('sicurezza e privacy', () => {
  it('nessun dato sensibile nei log né nel database', async () => {
    const env = await agentEnv();
    const logs: string[] = [];
    env.ctx.log = {
      info: (m, meta) => logs.push(m + JSON.stringify(meta ?? {})),
      warn: (m, meta) => logs.push(m + JSON.stringify(meta ?? {})),
      error: (m, meta) => logs.push(m + JSON.stringify(meta ?? {})),
    };
    const secrets = ['Ciao2024', '4111111111111111', '4111 1111 1111 1111', '356938035643809', 'F2LXK3ABHG7K', '482910', '553311'];
    await consent(env);
    await say(env, waText('Il mio iPhone 13 ha IMEI 356938035643809 e seriale F2LXK3ABHG7K'));
    await say(env, waText('codice di sblocco 482910'));
    await say(env, waButton('noop', 'x'));
    // Conversazione nuova per provare anche carta e password (la prima è passata a una persona).
    await consent(env, OTHER);
    await say(env, waText('La mia password è Ciao2024 e la carta 4111 1111 1111 1111, OTP: 553311', OTHER));

    const dump: string[] = [];
    for (const t of TABLE_NAMES) dump.push(JSON.stringify(await env.store.table(t).findMany()));
    const all = dump.join('\n') + logs.join('\n');
    for (const s of secrets) expect(all, s).not.toContain(s);
    // Telefoni: mai in chiaro (solo HMAC e cifrati).
    expect(all).not.toContain(CUSTOMER);
    expect(all).not.toContain(OTHER);
    // Chi invia dati vietati viene avvisato e passato a una persona (qui il numero non è di test: messaggio bloccato).
    const other = await conversation(env);
    expect(other.status).toBe('human');
    const warned = await env.store.table('agent_messages').findMany({ conversation_id: other.id, direction: 'out' });
    expect(warned.some((m) => /non vanno mai inviati/.test(m.text))).toBe(true);
  });

  it('la risposta con un prezzo non verificato diventa bozza da approvare', async () => {
    const env = await agentEnv();
    const fake: AgentModel = {
      simulated: true,
      step: async (): Promise<AgentStep> => ({
        kind: 'reply',
        usage: { model: 'claude-haiku-5-5', inputTokens: 1000, outputTokens: 100, latencyMs: 50 },
        reply: { reply: 'Il cambio display costa 50 € e ci vuole 1 ora. Siamo centro assistenza autorizzato Apple.', buttons: [], intent: 'preventivo', device: null, problem: null, diagnosis: null, needs_deep_model: false },
      }),
    };
    env.ctx.agentModel = fake;
    await consent(env);
    await say(env, waText('Quanto costa il display?'));
    expect(lastSent(env).text).toMatch(/faccio controllare/);
    expect(wa(env).sent.some((s) => /50 €/.test(s.text ?? ''))).toBe(false);
    const draft = (await env.store.table('agent_outbox').findMany({ status: 'draft' }))[0]!;
    expect(draft).toBeTruthy();
    const notes = await env.store.table('agent_messages').findMany({ kind: 'note' });
    expect(notes.some((n) => /unverified_price/.test(n.text) && /apple_claim/.test(n.text))).toBe(true);
    // Il costo della risposta è registrato.
    const out = await env.store.table('agent_messages').findMany({ model: 'claude-haiku-5-5' });
    expect(out[0]!.cost_micros).toBe(150);
    // Lo staff può scartarla.
    const res = await env.call('POST', `/v1/agent/console/drafts/${draft.id}/discard`, { token: await env.marco() });
    expect(res.body.status).toBe('discarded');
  });

  it('invio solo ai numeri di test: ogni altro destinatario è bloccato', async () => {
    const env = await agentEnv();
    await say(env, waText('Ciao', OTHER));
    expect(wa(env).sent.length).toBe(0);
    const blocked = await env.store.table('agent_outbox').findMany({ status: 'blocked' });
    expect(blocked[0]!.block_reason).toMatch(/numeri di test/);
  });

  it('retry: un invio fallito viene ritentato', async () => {
    const env = await agentEnv();
    const client = wa(env);
    const real = client.sendButtons.bind(client);
    let fail = true;
    client.sendButtons = async (...a) => {
      if (fail) {
        fail = false;
        throw new Error('Meta 503');
      }
      return real(...a);
    };
    await say(env, waText('Ciao'));
    const row = (await env.store.table('agent_outbox').findMany())[0]!;
    expect(row).toMatchObject({ status: 'pending', attempts: 1 });
    env.clock.advance(5 * MINUTE);
    await env.call('POST', '/v1/internal/jobs/run', { headers: { 'x-internal-secret': 'test-internal-jobs-secret-0123456789' } });
    expect((await env.store.table('agent_outbox').get(row.id))!.status).toBe('sent');
  });

  it('limite di messaggi per numero', async () => {
    const env = await agentEnv({ AGENT_RATE_LIMIT: '5' });
    await consent(env);
    for (let i = 0; i < 8; i++) await post(env, envelope([waText(`messaggio ${i}`)]));
    const notices = wa(env).sent.filter((s) => /molto velocemente/.test(s.text ?? ''));
    expect(notices.length).toBe(1);
  });

  it('tetto di spesa giornaliero: oltre, l’agente passa a una persona', async () => {
    const env = await agentEnv({ AGENT_DAILY_BUDGET_USD: '0.0001' });
    env.ctx.agentModel = {
      simulated: true,
      step: async () => ({
        kind: 'reply',
        usage: { model: 'claude-opus-5-5', inputTokens: 10_000, outputTokens: 1000, latencyMs: 10 },
        reply: { reply: 'Dimmi pure.', buttons: [], intent: 'saluto', device: null, problem: null, diagnosis: null, needs_deep_model: false },
      }),
    };
    await consent(env);
    await say(env, waText('ciao'));
    await say(env, waText('ancora'));
    expect((await conversation(env)).handoff_reason).toMatch(/tetto di spesa/);
  });
});

describe('consensi', () => {
  it('senza consenso al servizio nessuna chiamata al modello e nessuno strumento', async () => {
    const env = await agentEnv();
    let calls = 0;
    const model = env.ctx.agentModel;
    env.ctx.agentModel = { simulated: true, step: (i) => (calls++, model.step(i)) };
    await say(env, waText('Il mio iPhone 13 non carica, vorrei prenotare'));
    await say(env, waText('Quanto costa?'));
    expect(calls).toBe(0);
    expect(await env.store.table('agent_tool_calls').count()).toBe(0);
    await say(env, waButton('consent_service_no', 'No, grazie'));
    expect(lastSent(env).text).toMatch(/non salviamo altro/);
    const c = await env.store.table('agent_consents').findMany();
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ kind: 'service', granted: false });
  });

  it('foto solo con consenso media dedicato; poi salvata in privato con scadenza', async () => {
    const env = await agentEnv();
    wa(env).media.set('777', { bytes: new Uint8Array([0xff, 0xd8, 0xff]), mime: 'image/jpeg' });
    await consent(env);
    const photo = { from: CUSTOMER, id: `wamid.TEST${++seq}`, timestamp: '1', type: 'image', image: { id: '777', mime_type: 'image/jpeg', caption: 'schermo del mio iPhone 13' } };
    await say(env, photo);
    expect(lastSent(env).text).toMatch(/consenso/);
    expect(await env.store.table('agent_media').count()).toBe(0);
    await say(env, waButton('consent_media_yes', 'Sì, usa i media'));
    await say(env, { ...photo, id: `wamid.TEST${++seq}` });
    const media = (await env.store.table('agent_media').findMany())[0]!;
    expect(new Date(media.expires_at).getTime() - env.clock.now().getTime()).toBeGreaterThan(29 * 24 * HOUR);
    // Scaduto: il job cancella il file.
    env.clock.advance(31 * 24 * HOUR);
    await env.call('POST', '/v1/internal/jobs/run', { headers: { 'x-internal-secret': 'test-internal-jobs-secret-0123456789' } });
    expect((await env.store.table('agent_media').get(media.id))!.deleted_at).not.toBeNull();
    expect(await env.ctx.files.get(media.file_key)).toBeNull();
  });
});

describe('console del negozio: permessi', () => {
  it('serve l’accesso e un ruolo; lo staff non vede costi, export né cancellazioni', async () => {
    const env = await agentEnv();
    await consent(env);
    const conv = await conversation(env);
    expect((await env.call('GET', '/v1/agent/console/conversations')).status).toBe(401);

    const staff = await env.marco();
    expect((await env.call('GET', '/v1/agent/console/me', { token: staff })).body).toEqual({ role: 'staff' });
    const list = await env.call('GET', '/v1/agent/console/conversations', { token: staff });
    expect(list.body.items[0]).toMatchObject({ id: conv.id, channel: 'whatsapp', demo: true });
    expect(JSON.stringify(list.body)).not.toContain(CUSTOMER);
    for (const path of ['/v1/agent/console/costs', '/v1/agent/console/export.csv']) {
      expect((await env.call('GET', path, { token: staff })).status).toBe(403);
    }
    expect((await env.call('POST', `/v1/agent/console/contacts/${conv.contact_id}/erase`, { token: staff })).status).toBe(403);

    const admin = await env.giulia();
    expect((await env.call('GET', '/v1/agent/console/costs', { token: admin })).status).toBe(200);
    const csv = await env.call('GET', '/v1/agent/console/export.csv', { token: admin });
    expect(csv.status).toBe(200);
    expect(String(csv.body)).toContain('conversazione,canale');
  });

  it('nessun ruolo configurato: console vietata a tutti', async () => {
    const env = await agentEnv({ AGENT_ADMIN_EMAILS: '', AGENT_STAFF_EMAILS: '' });
    expect((await env.call('GET', '/v1/agent/console/conversations', { token: await env.giulia() })).status).toBe(403);
  });

  it('pausa, presa in carico, riattivazione', async () => {
    const env = await agentEnv();
    await consent(env);
    const conv = await conversation(env);
    const staff = await env.marco();
    await env.call('POST', `/v1/agent/console/conversations/${conv.id}/pause`, { token: staff });
    const before = wa(env).sent.length;
    await say(env, waText('Il mio iPhone 13 non carica'));
    expect(wa(env).sent.length).toBe(before);
    await env.call('POST', `/v1/agent/console/conversations/${conv.id}/take`, { token: staff });
    const r = await env.call('POST', `/v1/agent/console/conversations/${conv.id}/reply`, { token: staff, body: { text: 'Ciao, sono Marco del negozio' } });
    expect(r.body.status).toBe('sent');
    expect(lastSent(env).text).toBe('Ciao, sono Marco del negozio');
    await env.call('POST', `/v1/agent/console/conversations/${conv.id}/resume`, { token: staff });
    await say(env, waText('Il mio iPhone 13 non carica'));
    expect(lastSent(env).text).toMatch(/altro cavo/);
    const detail = await env.call('GET', `/v1/agent/console/conversations/${conv.id}`, { token: staff });
    expect(detail.body.consents).toEqual({ service: true, marketing: null, media_diagnosis: null });
  });

  it('cancellazione su richiesta: testi anonimizzati, telefono rimosso, nessun invio successivo', async () => {
    const env = await agentEnv();
    await consent(env);
    await say(env, waText('Il mio iPhone 13 non carica'));
    const conv = await conversation(env);
    const res = await env.call('POST', `/v1/agent/console/contacts/${conv.contact_id}/erase`, { token: await env.giulia() });
    expect(res.body).toEqual({ erased: true, conversations: 1 });
    const contact = (await env.store.table('agent_contacts').get(conv.contact_id))!;
    expect(contact.phone_enc).toBeNull();
    const msgs = await env.store.table('agent_messages').findMany({ conversation_id: conv.id });
    expect(msgs.every((m) => m.text === '[cancellato su richiesta]')).toBe(true);
    expect(await env.store.table('audit_log').findOne({ action: 'agent.console.erase' })).toBeTruthy();
  });
});

describe('chat del sito (stesso cervello)', () => {
  it('sessione, consenso e risposta', async () => {
    const env = await agentEnv();
    const s = await env.call('POST', '/v1/agent/web/session');
    expect(s.status).toBe(201);
    const token = s.body.token as string;
    const h = { 'x-agent-session': token };
    expect((await env.call('POST', '/v1/agent/web/messages', { body: { text: 'ciao' } })).status).toBe(401);
    const first = await env.call('POST', '/v1/agent/web/messages', { headers: h, body: { text: 'Ciao, il mio iPhone 13 non carica' } });
    expect(first.body.messages.at(-1).text).toMatch(/Non siamo un centro autorizzato Apple/);
    await env.call('POST', '/v1/agent/web/messages', { headers: h, body: { buttonId: 'consent_service_yes', text: 'Accetto' } });
    const r = await env.call('POST', '/v1/agent/web/messages', { headers: h, body: { text: 'Il mio iPhone 13 non carica' } });
    expect(r.body.messages.at(-1).text).toMatch(/altro cavo/);
    // Nessun messaggio WhatsApp per la chat del sito.
    expect(wa(env).sent.length).toBe(0);
    // Un'altra sessione non vede questi messaggi.
    const other = await env.call('GET', '/v1/agent/web/messages', { headers: { 'x-agent-session': 'x'.repeat(43) } });
    expect(other.body.messages).toEqual([]);
  });
});
