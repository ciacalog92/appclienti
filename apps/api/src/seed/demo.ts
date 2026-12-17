import type { PlanBenefit, PriceListItemRow } from '../infra/store/schema';
import type { Ctx } from '../domain/context';
import { generatePdfDocument, receiptSections } from '../domain/documents';
import { hashPassword, sha256, uuid } from '../lib/crypto';
import { last4 } from '../lib/mask';
import { addMonths, DAY, HOUR } from '../lib/time';
import { CONSENT_KINDS, PART_TIER_LABELS, type NotificationType, type PartTier, type RepairStatus } from '@bottega/shared';

/**
 * DATI DEMO — tutto ciò che è creato qui è di prova: persone, dispositivi,
 * listino e prezzi del listino sono esempi da sostituire con i dati reali del
 * gestionale. I prezzi dei PIANI sono invece quelli indicati nel brief e
 * restano modificabili dal backend.
 */

export const DEMO_PASSWORD = 'Bottega2026';
export const DEMO_USERS = {
  giulia: { email: 'demo@bottegatech.example', fullName: 'Giulia Rossi' },
  marco: { email: 'marco@bottegatech.example', fullName: 'Marco Bianchi' },
};
/** Mostrato dall'app nella schermata di accesso, solo in modalità demo. */
export const DEMO_ACCOUNT = { email: DEMO_USERS.giulia.email, password: DEMO_PASSWORD };

const LIST_VERSION = 'demo-2026-12';

type Item = [sku: string, cat: PriceListItemRow['device_category'], model: string, problem: PriceListItemRow['problem_category'], type: string, tier: PartTier | null, cents: number, minutes: number, warranty: number, downgrade?: boolean];

const PRICE_LIST: Item[] = [
  ['IP13P-SCR-ECO', 'iphone', 'iPhone 13 Pro', 'screen', 'Sostituzione display', 'economy', 8900, 60, 6, true],
  ['IP13P-SCR-PRE', 'iphone', 'iPhone 13 Pro', 'screen', 'Sostituzione display', 'premium', 15900, 60, 12],
  ['IP13P-SCR-ORI', 'iphone', 'iPhone 13 Pro', 'screen', 'Sostituzione display', 'original', 27900, 90, 12],
  ['IP13-SCR-ECO', 'iphone', 'iPhone 13', 'screen', 'Sostituzione display', 'economy', 7900, 60, 6, true],
  ['IP13-SCR-PRE', 'iphone', 'iPhone 13', 'screen', 'Sostituzione display', 'premium', 13900, 60, 12],
  ['IP13-SCR-ORI', 'iphone', 'iPhone 13', 'screen', 'Sostituzione display', 'original', 25900, 90, 12],
  ['IP-SCR-PRE', 'iphone', '*', 'screen', 'Sostituzione display', 'premium', 11900, 60, 12],
  ['IP-SCR-ORI', 'iphone', '*', 'screen', 'Sostituzione display', 'original', 22900, 90, 12],
  ['IP-BAT-PRE', 'iphone', '*', 'battery', 'Sostituzione batteria', 'premium', 6900, 45, 12],
  ['IP-BAT-ORI', 'iphone', '*', 'battery', 'Sostituzione batteria', 'original', 9900, 45, 12],
  ['IP-CHG', 'iphone', '*', 'charging', 'Sostituzione connettore di ricarica', null, 7900, 60, 6],
  ['IP-CAM-PRE', 'iphone', '*', 'camera', 'Sostituzione fotocamera posteriore', 'premium', 11900, 60, 12],
  ['IP-CAM-ORI', 'iphone', '*', 'camera', 'Sostituzione fotocamera posteriore', 'original', 18900, 60, 12],
  ['IP-AUD', 'iphone', '*', 'audio', 'Sostituzione altoparlante o microfono', null, 6900, 60, 6],
  ['IP-BTN', 'iphone', '*', 'buttons', 'Riparazione tasti', null, 5900, 60, 6],
  ['IP-H2O', 'iphone', '*', 'water', 'Pulizia da ossidazione e diagnosi', null, 4900, 2880, 0],
  ['IP-SW', 'iphone', '*', 'software', 'Ripristino e aggiornamento software', null, 3900, 60, 1],
  ['IP-NET', 'iphone', '*', 'connectivity', 'Diagnosi antenne e connettività', null, 3900, 60, 1],
  ['IPAD-SCR-PRE', 'ipad', '*', 'screen', 'Sostituzione vetro e display', 'premium', 12900, 120, 12],
  ['IPAD-SCR-ORI', 'ipad', '*', 'screen', 'Sostituzione vetro e display', 'original', 24900, 120, 12],
  ['IPAD-BAT', 'ipad', '*', 'battery', 'Sostituzione batteria', 'premium', 9900, 120, 12],
  ['IPAD-CHG', 'ipad', '*', 'charging', 'Sostituzione connettore di ricarica', null, 8900, 120, 6],
  ['IPAD-SW', 'ipad', '*', 'software', 'Ripristino e aggiornamento software', null, 3900, 60, 1],
  ['MAC-BAT-PRE', 'mac', '*', 'battery', 'Sostituzione batteria', 'premium', 14900, 180, 12],
  ['MAC-BAT-ORI', 'mac', '*', 'battery', 'Sostituzione batteria', 'original', 21900, 180, 12],
  ['MAC-KBD', 'mac', '*', 'buttons', 'Sostituzione tastiera', 'premium', 19900, 1440, 12],
  ['MAC-SCR', 'mac', '*', 'screen', 'Sostituzione display', 'original', 39900, 1440, 12],
  ['MAC-SW', 'mac', '*', 'software', 'Ottimizzazione e reinstallazione macOS', null, 5900, 240, 1],
  ['MAC-CLEAN', 'mac', '*', 'other', 'Pulizia interna e pasta termica', null, 6900, 240, 3],
  ['MAC-H2O', 'mac', '*', 'water', 'Pulizia da liquidi e diagnosi', null, 7900, 2880, 0],
  ['W-SCR', 'watch', '*', 'screen', 'Sostituzione vetro e display', 'premium', 11900, 1440, 6],
  ['W-BAT', 'watch', '*', 'battery', 'Sostituzione batteria', 'premium', 7900, 1440, 6],
];

export const LEGAL_NOTE =
  'Piano di assistenza del negozio: non è una polizza assicurativa e non copre danni accidentali, furto o smarrimento. ' +
  'Recesso entro 14 giorni e disdetta in qualsiasi momento con effetto a fine periodo.';

const b = (code: string, label: string, detail: string, perYear: number | null = null, capCents: number | null = null): PlanBenefit => ({
  code,
  label,
  detail,
  perYear,
  capCents,
});

/** Benefici: PROPOSTA da validare con il titolare. Prezzi: dal brief, annuale = 10 mensilità. */
export const PLANS: { code: string; name: string; tagline: string; monthly: number; devices: number; addon?: boolean; benefits: PlanBenefit[] }[] = [
  {
    code: 'base',
    name: 'Base',
    tagline: 'L’essenziale per un dispositivo',
    monthly: 690,
    devices: 1,
    benefits: [
      b('health_check', 'Controllo salute annuale', 'Un controllo completo in negozio ogni anno', 1),
      b('labor_discount', 'Sconto 10% sulla manodopera', 'Su tutte le riparazioni del dispositivo coperto'),
      b('priority', 'Priorità sugli appuntamenti', 'Slot riservati agli iscritti'),
      b('refurb_discount', 'Sconto 5% sui ricondizionati', 'Fino a 30 € di sconto', null, 3000),
    ],
  },
  {
    code: 'plus',
    name: 'Plus',
    tagline: 'Più controlli e più sconti',
    monthly: 1290,
    devices: 1,
    benefits: [
      b('health_check', 'Due controlli salute all’anno', 'Controllo completo in negozio ogni sei mesi', 2),
      b('labor_discount', 'Sconto 20% sulla manodopera', 'Su tutte le riparazioni del dispositivo coperto'),
      b('battery_discount', 'Batteria scontata del 30%', 'Una sostituzione batteria all’anno', 1),
      b('loaner', 'Dispositivo di cortesia', 'Durante la riparazione, se disponibile'),
      b('refurb_discount', 'Sconto 10% sui ricondizionati', 'Fino a 60 € di sconto', null, 6000),
      b('priority_chat', 'Assistenza chat prioritaria', 'Risposta entro 4 ore lavorative'),
    ],
  },
  {
    code: 'famiglia',
    name: 'Famiglia',
    tagline: 'Fino a 4 dispositivi, un solo titolare',
    monthly: 1990,
    devices: 4,
    benefits: [
      b('health_check', 'Controllo salute annuale per ogni dispositivo', 'Fino a 4 controlli all’anno', 4),
      b('labor_discount', 'Sconto 20% sulla manodopera', 'Per tutti i dispositivi coperti'),
      b('family_admin', 'Gestione familiare', 'Il titolare gestisce dispositivi e approvazioni'),
      b('refurb_discount', 'Sconto 10% sui ricondizionati', 'Fino a 60 € per dispositivo', null, 6000),
    ],
  },
  {
    code: 'business',
    name: 'Business',
    tagline: 'Per studi e piccole aziende',
    monthly: 4900,
    devices: 5,
    benefits: [
      b('sla', 'Intervento prioritario', 'Presa in carico entro 1 giorno lavorativo'),
      b('labor_discount', 'Sconto 25% sulla manodopera', 'Su tutti i dispositivi aziendali coperti'),
      b('loaner', 'Dispositivo sostitutivo', 'Durante la riparazione, se disponibile'),
      b('health_check', 'Controllo del parco dispositivi', 'Due sessioni all’anno in negozio o in sede', 2),
      b('fleet_report', 'Report annuale', 'Stato e scadenze di tutti i dispositivi'),
    ],
  },
  {
    code: 'business_web',
    name: 'Business Web',
    tagline: 'Dispositivi, sito web e gestionale',
    monthly: 9900,
    devices: 5,
    benefits: [
      b('business_all', 'Tutto il piano Business', 'Per fino a 5 dispositivi'),
      b('web_maintenance', 'Manutenzione del sito', 'Aggiornamenti di sicurezza e backup'),
      b('web_hours', 'Interventi web inclusi', 'Fino a 4 ore al mese'),
      b('gestionale_support', 'Supporto al gestionale', 'Assistenza e backup dei dati'),
    ],
  },
  {
    code: 'extra_device',
    name: 'Dispositivo extra',
    tagline: 'Aggiungi un dispositivo al tuo piano',
    monthly: 800,
    devices: 1,
    addon: true,
    benefits: [b('same_benefits', 'Stessi vantaggi del piano attivo', 'Per un dispositivo in più')],
  },
];

export interface SeedOptions {
  /** Famiglia demo (Giulia titolare, Marco familiare). I test di isolamento la escludono. */
  family?: boolean;
  /** Non fermarsi se i piani esistono già (caricamento a più istanze, vedi seed/once.ts). */
  ignoreExisting?: boolean;
}

export async function seedDemo(ctx: Ctx, opts: SeedOptions = {}): Promise<{ ids: Record<string, string> }> {
  const s = ctx.store;
  if (!opts.ignoreExisting && (await s.table('plans').count())) return { ids: {} };
  const now = ctx.clock.now();
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const ahead = (ms: number) => new Date(now.getTime() + ms).toISOString();
  const date = (iso: string) => iso.slice(0, 10);

  /* ---------- sede, listino, piani ---------- */
  const location = await s.table('locations').insert({
    id: uuid(),
    name: 'Bottega Tech · Siena',
    address: 'Indirizzo demo, 53100 Siena (SI)',
    phone: ctx.config.SUPPORT_PHONE,
    opening_hours: ['Lun–Ven 9:30–13:00 · 15:30–19:30', 'Sabato 9:30–13:00', 'Domenica chiuso'],
    service_modes: ['in_store', 'home_pickup', 'courier'],
    active: true,
  });
  for (const [sku, cat, model, problem, type, tier, cents, minutes, warranty, downgrade] of PRICE_LIST) {
    await s.table('price_list_items').insert({
      id: uuid(),
      sku,
      device_category: cat,
      model_match: model,
      problem_category: problem,
      repair_type: type,
      part_tier: tier,
      price_cents: cents,
      duration_minutes: minutes,
      warranty_months: warranty,
      is_downgrade: downgrade ?? false,
      active: true,
      list_version: LIST_VERSION,
      updated_at: now.toISOString(),
    });
  }
  const planIds: Record<string, string> = {};
  for (const [i, p] of PLANS.entries()) {
    const row = await s.table('plans').insert({
      id: uuid(),
      code: p.code,
      name: p.name,
      tagline: p.tagline,
      monthly_cents: p.monthly,
      yearly_cents: p.monthly * 10,
      max_devices: p.devices,
      is_addon: p.addon ?? false,
      benefits: p.benefits,
      legal_note: LEGAL_NOTE,
      active: true,
      sort_order: i,
    });
    planIds[p.code] = row.id;
  }

  /* ---------- clienti ---------- */
  const pwd = await hashPassword(DEMO_PASSWORD, ctx.config.SCRYPT_COST);
  const mkUser = async (u: { email: string; fullName: string }, phone: string | null) => {
    const row = await s.table('users').insert({
      id: uuid(),
      email: u.email,
      phone,
      phone_verified_at: phone ? ago(200 * DAY) : null,
      email_verified_at: ago(400 * DAY),
      password_hash: pwd,
      full_name: u.fullName,
      senior_mode: false,
      terms_version: ctx.config.TERMS_VERSION,
      created_at: ago(400 * DAY),
      updated_at: ago(10 * DAY),
      deleted_at: null,
    });
    for (const kind of CONSENT_KINDS) {
      await s.table('consents').insert({
        id: uuid(),
        user_id: row.id,
        kind,
        granted: kind === 'service_notifications',
        policy_version: ctx.config.TERMS_VERSION,
        source: 'signup',
        created_at: row.created_at,
      });
    }
    return row;
  };
  const giulia = await mkUser(DEMO_USERS.giulia, '+393330000001');
  const marco = await mkUser(DEMO_USERS.marco, null);

  /* ---------- dispositivi ---------- */
  const mkDevice = async (owner: string, d: { category: 'iphone' | 'ipad' | 'mac'; model: string; gb: number; color: string; serial: string; imei?: string; purchase: string; primary: boolean }) =>
    s.table('devices').insert({
      id: uuid(),
      owner_user_id: owner,
      org_id: null,
      assigned_user_id: null,
      category: d.category,
      model: d.model,
      capacity_gb: d.gb,
      color: d.color,
      nickname: null,
      serial_enc: ctx.cipher.encrypt(d.serial),
      serial_last4: last4(d.serial),
      imei_enc: d.imei ? ctx.cipher.encrypt(d.imei) : null,
      imei_last4: d.imei ? last4(d.imei) : null,
      purchase_date: d.purchase,
      apple_warranty_until: `${Number(d.purchase.slice(0, 4)) + 1}${d.purchase.slice(4)}`,
      shop_warranty_until: null,
      is_primary: d.primary,
      created_at: ago(380 * DAY),
      archived_at: null,
    });
  const iphone = await mkDevice(giulia.id, { category: 'iphone', model: 'iPhone 13 Pro', gb: 256, color: 'Grafite', serial: 'G7XQ2LMN4P', imei: '356938035643809', purchase: '2022-03-10', primary: true });
  const mac = await mkDevice(giulia.id, { category: 'mac', model: 'MacBook Air M1 (2020)', gb: 256, color: 'Argento', serial: 'C02FK3LQ1Q', purchase: '2021-01-15', primary: false });
  await mkDevice(giulia.id, { category: 'ipad', model: 'iPad (9ª generazione)', gb: 64, color: 'Grigio siderale', serial: 'DMPHX9K2Q1', purchase: '2023-09-01', primary: false });
  const marcoPhone = await mkDevice(marco.id, { category: 'iphone', model: 'iPhone 12', gb: 128, color: 'Blu', serial: 'F17DQ8PLN2', imei: '353918101234567', purchase: '2021-02-20', primary: true });

  for (const [months, pct, cycles, source] of [
    [36, 97, 120, 'shop'],
    [24, 92, 410, 'shop'],
    [11, 81, 790, 'shop'],
    [10, 100, 2, 'shop'],
    [1, 96, 280, 'customer'],
  ] as const) {
    await s.table('battery_readings').insert({ id: uuid(), device_id: iphone.id, health_pct: pct, cycle_count: cycles, source, measured_at: ago(months * 30 * DAY) });
  }
  await s.table('battery_readings').insert({ id: uuid(), device_id: mac.id, health_pct: 88, cycle_count: 412, source: 'shop', measured_at: ago(150 * DAY) });

  /* ---------- riparazioni ---------- */
  const timeline = async (repairId: string, steps: [RepairStatus, number, string | null][], tech: string) => {
    for (const [status, msAgo, note] of steps) {
      await s.table('repair_events').insert({
        id: uuid(),
        repair_id: repairId,
        status,
        occurred_at: ago(msAgo),
        public_note: note,
        technician_name: tech,
        photos: [],
        external_event_id: `seed:${repairId}:${status}`,
        source: 'gestionale',
        created_at: ago(msAgo),
      });
    }
  };
  const mkRepair = async (r: { code: string; customer: string; device: string; status: RepairStatus; problem: string; tech: string; intake: number; done?: number; eta?: string | null }) =>
    s.table('repairs').insert({
      id: uuid(),
      code: r.code,
      gestionale_ref: `SEED-${r.code}`,
      customer_user_id: r.customer,
      org_id: null,
      device_id: r.device,
      booking_id: null,
      status: r.status,
      status_changed_at: ago(r.done ?? 3 * HOUR),
      problem_summary: r.problem,
      technician_name: r.tech,
      intake_at: ago(r.intake),
      estimated_ready_at: r.eta ?? null,
      ready_at: r.done ? ago(r.done + DAY) : null,
      completed_at: r.done ? ago(r.done) : null,
      pickup_code_hash: null,
      pickup_code_enc: null,
      pickup_delegate_name: null,
      pickup_reminder_sent_at: null,
      version: 1,
      created_at: ago(r.intake),
      updated_at: ago(r.done ?? 3 * HOUR),
    });
  const mkQuote = async (repairId: string, status: 'approved' | 'pending', lines: { kind: 'part' | 'labor' | 'discount'; description: string; tier?: PartTier; cents: number; warranty?: number }[], createdAgo: number, validUntil: string) => {
    const q = await s.table('quotes').insert({
      id: uuid(),
      repair_id: repairId,
      version: 1,
      status,
      total_cents: lines.reduce((t, l) => t + l.cents, 0),
      valid_until: validUntil,
      notes: status === 'pending' ? 'Prezzi IVA inclusa. Il dispositivo resta in negozio fino alla tua risposta.' : null,
      decided_at: status === 'approved' ? ago(createdAgo - HOUR) : null,
      decided_by_user_id: status === 'approved' ? giulia.id : null,
      rejection_reason: null,
      created_at: ago(createdAgo),
    });
    for (const [i, l] of lines.entries()) {
      await s.table('quote_lines').insert({
        id: uuid(),
        quote_id: q.id,
        position: i,
        kind: l.kind,
        description: l.description,
        part_tier: l.tier ?? null,
        qty: 1,
        unit_price_cents: l.cents,
        is_downgrade: false,
        warranty_months: l.warranty ?? null,
      });
    }
    return q;
  };
  const paidRepair = async (repair: { id: string; code: string }, deviceId: string, model: string, cents: number, provider: 'in_store' | 'demo', msAgo: number) => {
    const pay = await s.table('payments').insert({
      id: uuid(),
      user_id: giulia.id,
      purpose: 'repair',
      reference_id: repair.id,
      amount_cents: cents,
      currency: 'EUR',
      status: 'succeeded',
      provider,
      provider_ref: `seed-${repair.code}`,
      idempotency_key: `seed-${repair.id}`,
      failure_reason: null,
      receipt_document_id: null,
      created_at: ago(msAgo),
      updated_at: ago(msAgo),
      succeeded_at: ago(msAgo),
    });
    const receipt = await generatePdfDocument(ctx, {
      ownerUserId: giulia.id,
      kind: 'receipt',
      title: 'Ricevuta di pagamento',
      subtitle: `N. ${pay.id.slice(0, 8).toUpperCase()}`,
      repairId: repair.id,
      deviceId,
      paymentId: pay.id,
      sections: receiptSections({ customerName: giulia.full_name, description: `Riparazione ${repair.code} · ${model}`, amountCents: cents, method: provider === 'in_store' ? 'Carta, in negozio' : 'Pagamento in app (DEMO)', paidAt: ago(msAgo) }),
    });
    await s.table('documents').update(receipt.id, { issued_at: ago(msAgo) });
    await s.table('payments').update(pay.id, { receipt_document_id: receipt.id });
  };
  const warrantyDoc = async (repair: { id: string; code: string }, deviceId: string, model: string, part: string, tier: PartTier | null, deliveredAgo: number, months: number) => {
    const until = addMonths(new Date(now.getTime() - deliveredAgo), months).toISOString();
    const doc = await generatePdfDocument(ctx, {
      ownerUserId: giulia.id,
      kind: 'warranty',
      title: `Garanzia riparazione ${repair.code}`,
      subtitle: model,
      deviceId,
      repairId: repair.id,
      sections: [
        { heading: 'Riparazione', rows: [['Cliente', giulia.full_name], ['Dispositivo', model], ['Riparazione n.', repair.code], ['Ricambio', `${part}${tier ? ` (${PART_TIER_LABELS[tier]})` : ''}`], ['Valida fino al', until.slice(0, 10)]] },
        { heading: 'Condizioni', paragraphs: [`Garanzia di ${months} mesi su ricambio e lavorazione. Non copre danni accidentali, liquidi o interventi di terzi.`] },
      ],
    });
    await s.table('documents').update(doc.id, { issued_at: ago(deliveredAgo) });
    return date(until);
  };

  // 1) Batteria iPhone, consegnata 10 mesi fa
  const r1 = await mkRepair({ code: 'BT-2026-0031', customer: giulia.id, device: iphone.id, status: 'delivered', problem: 'Batteria al 81%, spegnimenti improvvisi', tech: 'Luca', intake: 302 * DAY, done: 300 * DAY });
  await timeline(r1.id, [
    ['received', 302 * DAY, 'Dispositivo ricevuto in negozio.'],
    ['diagnosis', 301.9 * DAY, 'Batteria al 81% con 790 cicli: sostituzione consigliata.'],
    ['in_repair', 301 * DAY, null],
    ['testing', 300.95 * DAY, 'Collaudo ricarica e consumi.'],
    ['ready', 300.9 * DAY, 'Pronto per il ritiro.'],
    ['delivered', 300 * DAY, 'Consegnato. Garanzia attiva.'],
  ], 'Luca');
  await mkQuote(r1.id, 'approved', [
    { kind: 'part', description: 'Batteria iPhone 13 Pro', tier: 'original', cents: 7400, warranty: 12 },
    { kind: 'labor', description: 'Manodopera', cents: 2500 },
  ], 301.9 * DAY, ago(295 * DAY));
  await paidRepair(r1, iphone.id, iphone.model, 9900, 'in_store', 300 * DAY);
  const shopUntil = await warrantyDoc(r1, iphone.id, iphone.model, 'Batteria iPhone 13 Pro', 'original', 300 * DAY, 12);
  await s.table('devices').update(iphone.id, { shop_warranty_until: shopUntil });

  // 2) Pulizia MacBook, consegnata 5 mesi fa
  const r2 = await mkRepair({ code: 'BT-2026-0094', customer: giulia.id, device: mac.id, status: 'delivered', problem: 'Ventola rumorosa e surriscaldamento', tech: 'Sara', intake: 152 * DAY, done: 150 * DAY });
  await timeline(r2.id, [
    ['received', 152 * DAY, 'Dispositivo ricevuto in negozio.'],
    ['diagnosis', 151.8 * DAY, 'Polvere nel dissipatore, pasta termica secca.'],
    ['in_repair', 151 * DAY, null],
    ['testing', 150.9 * DAY, 'Test sotto carico: temperature nella norma.'],
    ['ready', 150.8 * DAY, null],
    ['delivered', 150 * DAY, 'Consegnato. Garanzia attiva.'],
  ], 'Sara');
  await mkQuote(r2.id, 'approved', [{ kind: 'labor', description: 'Pulizia interna e pasta termica', cents: 6900, warranty: 3 }], 151.8 * DAY, ago(145 * DAY));
  await paidRepair(r2, mac.id, mac.model, 6900, 'demo', 150 * DAY);
  const macUntil = await warrantyDoc(r2, mac.id, mac.model, 'Pasta termica', null, 150 * DAY, 3);
  await s.table('devices').update(mac.id, { shop_warranty_until: macUntil });

  // 3) Display iPhone: preventivo in attesa di approvazione
  const booking = await s.table('bookings').insert({
    id: uuid(),
    customer_user_id: giulia.id,
    device_id: iphone.id,
    location_id: location.id,
    service_mode: 'in_store',
    slot_id: `${location.id}|in_store|${ago(2 * DAY)}`,
    starts_at: ago(2 * DAY),
    ends_at: ago(2 * DAY - 30 * 60_000),
    problem_category: 'screen',
    problem_description: 'Caduto a terra: vetro crepato e touch che non risponde in basso.',
    est_min_cents: 8900,
    est_max_cents: 27900,
    status: 'completed',
    gestionale_ref: 'SEED-GB-0001',
    reminder_sent_at: ago(3 * DAY),
    created_at: ago(5 * DAY),
    updated_at: ago(2 * DAY),
    cancelled_at: null,
  });
  const r3 = await mkRepair({ code: 'BT-2026-0142', customer: giulia.id, device: iphone.id, status: 'awaiting_approval', problem: 'Vetro crepato e touch che non risponde nella parte bassa', tech: 'Luca', intake: 2 * DAY, eta: ahead(2 * DAY) });
  await s.table('repairs').update(r3.id, { booking_id: booking.id });
  await timeline(r3.id, [
    ['received', 2 * DAY, 'Dispositivo ricevuto in negozio. Accessori consegnati: nessuno.'],
    ['diagnosis', 1 * DAY, 'Display OLED danneggiato, touch intermittente nella parte bassa. Scocca e Face ID integri.'],
    ['awaiting_approval', 3 * HOUR, 'Preventivo pronto da approvare.'],
  ], 'Luca');
  await mkQuote(r3.id, 'pending', [
    { kind: 'part', description: 'Display OLED iPhone 13 Pro', tier: 'premium', cents: 13400, warranty: 12 },
    { kind: 'labor', description: 'Manodopera sostituzione display', cents: 2500 },
    { kind: 'discount', description: 'Sconto Piano Plus su manodopera (−20%)', cents: -500 },
  ], 3 * HOUR, ahead(6 * DAY));

  // Marco: iPhone pronto per il ritiro (serve ai test di isolamento)
  const r4 = await mkRepair({ code: 'BT-2026-0150', customer: marco.id, device: marcoPhone.id, status: 'ready', problem: 'Batteria scarica in poche ore', tech: 'Sara', intake: 3 * DAY });
  await s.table('repairs').update(r4.id, { ready_at: ago(5 * HOUR), status_changed_at: ago(5 * HOUR), pickup_code_hash: sha256('MARCO234'), pickup_code_enc: ctx.cipher.encrypt('MARCO234') });
  await timeline(r4.id, [
    ['received', 3 * DAY, null],
    ['in_repair', 2 * DAY, null],
    ['ready', 5 * HOUR, 'Pronto per il ritiro.'],
  ], 'Sara');

  /* ---------- piano Plus attivo ---------- */
  const subStart = new Date(now.getTime() - 3 * DAY);
  const sub = await s.table('subscriptions').insert({
    id: uuid(),
    plan_id: planIds.plus!,
    owner_user_id: giulia.id,
    org_id: null,
    interval: 'month',
    status: 'active',
    price_cents: 1290,
    current_period_start: subStart.toISOString(),
    current_period_end: addMonths(subStart, 1).toISOString(),
    cancel_at_period_end: false,
    cancelled_at: null,
    grace_until: null,
    provider_ref: null,
    terms_version: ctx.config.TERMS_VERSION,
    renewal_reminder_for: null,
    benefit_reminder_for: null,
    created_at: ago(123 * DAY),
    updated_at: ago(3 * DAY),
  });
  await s.table('subscription_devices').insert({ id: uuid(), subscription_id: sub.id, device_id: iphone.id, added_at: ago(123 * DAY), removed_at: null });
  await s.table('benefit_usages').insert({ id: uuid(), subscription_id: sub.id, benefit_code: 'health_check', repair_id: null, amount_cents: 0, used_at: ago(60 * DAY) });
  const contract = await generatePdfDocument(ctx, {
    ownerUserId: giulia.id,
    kind: 'plan_contract',
    title: 'Piano Assistenza Plus',
    subtitle: 'Riepilogo del contratto di servizio',
    sections: [
      { heading: 'Riepilogo', rows: [['Intestatario', giulia.full_name], ['Piano', 'Plus'], ['Periodicità', 'Mensile'], ['Dispositivi coperti', iphone.model]] },
      { heading: 'Cosa non è', paragraphs: [LEGAL_NOTE] },
    ],
  });
  await s.table('documents').update(contract.id, { issued_at: ago(123 * DAY) });

  /* ---------- notifiche, chat ---------- */
  const mkNote = async (type: NotificationType, n: { category: 'repairs' | 'payments' | 'organization'; title: string; body: string; link: string; msAgo: number; read: boolean }) =>
    s.table('notifications').insert({
      id: uuid(),
      user_id: giulia.id,
      type,
      category: n.category,
      title: n.title,
      body: n.body,
      deep_link: n.link,
      data: {},
      read_at: n.read ? ago(n.msAgo - HOUR) : null,
      push_status: 'delivered',
      push_ticket_ids: [],
      push_error: null,
      fallback: false,
      fallback_status: 'none',
      created_at: ago(n.msAgo),
    });
  await mkNote('repair.received', { category: 'repairs', title: 'Dispositivo ricevuto', body: 'Abbiamo ricevuto il tuo iPhone 13 Pro. Ti aggiorniamo a ogni passaggio.', link: `bottegatech://riparazioni/${r3.id}`, msAgo: 2 * DAY, read: true });
  await mkNote('repair.status', { category: 'repairs', title: 'Aggiornamento riparazione', body: 'iPhone 13 Pro: il tecnico sta verificando il problema.', link: `bottegatech://riparazioni/${r3.id}`, msAgo: DAY, read: true });
  await mkNote('quote.ready', { category: 'repairs', title: 'Preventivo da approvare', body: 'Il preventivo per il tuo iPhone 13 Pro è pronto. Puoi approvarlo o rifiutarlo in app.', link: `bottegatech://riparazioni/${r3.id}/preventivo`, msAgo: 3 * HOUR, read: false });

  const ticket = await s.table('support_tickets').insert({
    id: uuid(),
    user_id: giulia.id,
    subject: 'Backup prima della riparazione',
    category: 'repair',
    status: 'waiting_customer',
    device_id: iphone.id,
    repair_id: null,
    rating: null,
    rating_comment: null,
    unread_for_customer: false,
    created_at: ago(6 * DAY),
    updated_at: ago(5.9 * DAY),
    closed_at: null,
  });
  for (const [kind, name, body, msAgo] of [
    ['system', 'Bottega Tech', 'Ciao! Un tecnico ti risponde negli orari di apertura. Bottega Tech non ti chiederà mai password, codici ricevuti via SMS o dati della carta.', 6 * DAY],
    ['customer', giulia.full_name, 'Devo fare il backup prima di portarvi l’iPhone? Ho poco spazio su iCloud.', 6 * DAY - 60_000],
    ['staff', 'Luca', 'Ciao Giulia! Sì, meglio farlo: puoi collegarlo al computer con il cavo e fare il backup lì, senza usare spazio iCloud. Se preferisci lo facciamo insieme in negozio.', 5.9 * DAY],
  ] as const) {
    await s.table('ticket_messages').insert({ id: uuid(), ticket_id: ticket.id, author_kind: kind, author_name: name, body, created_at: ago(msAgo) });
  }

  /* ---------- famiglia demo ---------- */
  const ids: Record<string, string> = { giulia: giulia.id, marco: marco.id, iphone: iphone.id, mac: mac.id, repairQuote: r3.id, repairMarco: r4.id, location: location.id, subscription: sub.id };
  if (opts.family !== false) {
    const org = await s.table('organizations').insert({ id: uuid(), kind: 'family', name: 'Famiglia Rossi (demo)', owner_user_id: giulia.id, monthly_budget_cents: 30000, created_at: ago(90 * DAY) });
    await s.table('memberships').insert({ id: uuid(), org_id: org.id, user_id: giulia.id, role: 'owner', status: 'active', can_approve_quotes: true, spending_limit_cents: null, created_at: ago(90 * DAY) });
    const mm = await s.table('memberships').insert({ id: uuid(), org_id: org.id, user_id: marco.id, role: 'member', status: 'active', can_approve_quotes: true, spending_limit_cents: 10000, created_at: ago(89 * DAY) });
    const ipad = (await s.table('devices').findOne({ owner_user_id: giulia.id, category: 'ipad' }))!;
    await s.table('devices').update(ipad.id, { org_id: org.id, assigned_user_id: marco.id, nickname: 'iPad di casa' });
    // Riparazione del iPad usato da Marco: preventivo oltre il suo limite, in attesa dell'ok di Giulia.
    const r5 = await mkRepair({ code: 'BT-2026-0157', customer: marco.id, device: ipad.id, status: 'awaiting_approval', problem: 'Vetro rotto in un angolo, touch che non risponde', tech: 'Sara', intake: DAY, eta: ahead(3 * DAY) });
    await s.table('repairs').update(r5.id, { org_id: org.id });
    await timeline(r5.id, [
      ['received', DAY, 'Dispositivo ricevuto in negozio.'],
      ['diagnosis', 20 * HOUR, 'Vetro e digitizer danneggiati. Display LCD integro ma si sostituisce insieme al vetro.'],
      ['awaiting_approval', 2 * HOUR, 'Preventivo pronto da approvare.'],
    ], 'Sara');
    const q5 = await mkQuote(r5.id, 'pending', [
      { kind: 'part', description: 'Vetro e display iPad (9ª generazione)', tier: 'premium', cents: 10400, warranty: 12 },
      { kind: 'labor', description: 'Manodopera sostituzione vetro e display', cents: 2500 },
    ], 2 * HOUR, ahead(6 * DAY));
    await s.table('approval_requests').insert({
      id: uuid(),
      org_id: org.id,
      repair_id: r5.id,
      quote_id: q5.id,
      quote_version: q5.version,
      requested_by_user_id: marco.id,
      amount_cents: q5.total_cents,
      reason: 'member_limit',
      status: 'pending',
      decided_by_user_id: null,
      decided_at: null,
      note: null,
      created_at: ago(HOUR),
    });
    await mkNote('approval.requested', { category: 'organization', title: 'Preventivo da approvare', body: 'Un membro del gruppo chiede la tua approvazione per il preventivo di un iPad (9ª generazione).', link: `bottegatech://gruppi/${org.id}`, msAgo: HOUR, read: false });
    Object.assign(ids, { family: org.id, familyMarco: mm.id, ipad: ipad.id, repairFamily: r5.id });
  }

  ctx.log.info('Dati DEMO caricati', { utenti: Object.values(DEMO_USERS).map((u) => u.email), password: DEMO_PASSWORD });
  return { ids };
}
