import { maskCardNumbers } from '../../lib/mask';

/**
 * Filtri deterministici dell'agente: girano PRIMA di Claude e PRIMA di
 * qualsiasi salvataggio. Non dipendono dal modello: anche se l'AI sbaglia,
 * password, OTP, codici di sblocco, carte, IMEI e seriali non vengono salvati
 * né inviati, e certe situazioni passano sempre a una persona.
 */

export type SensitiveFlag = 'card' | 'imei' | 'serial' | 'secret' | 'pickup_code' | 'phone';

const SECRET_WORDS =
  '(?:password|passw|pwd|passcode|codice\\s+(?:di\\s+)?sblocco|codice\\s+(?:di\\s+)?accesso|pin|otp|codice\\s+(?:di\\s+)?verifica|codice\\s+sms|cvv|cvc|apple\\s*id|id\\s+apple|icloud)';
/**
 * Parola chiave, qualche parola, separatore facoltativo («:», «=», «è») e un valore.
 * Il valore si nasconde se c'è un separatore oppure se contiene cifre.
 */
const SECRET_VALUE = new RegExp(`\\b(${SECRET_WORDS})\\b([^\\n:=]{0,25}?)(\\s*[:=]\\s*|\\s+(?:è|e'|is)\\s+|\\s+)([^\\s,;!?]{3,64})`, 'gi');
const IMEI = /\b\d{2}[ -]?\d{6}[ -]?\d{6}[ -]?\d\b/g;
/** Seriali Apple: 10-12 caratteri maiuscoli con lettere e cifre. */
const SERIAL = /\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{10,12}\b/g;
/** Codici ritiro e di prenotazione: 8 caratteri senza 0/O/1/I, oppure DEMO+4 cifre nei dati di prova. */
const PICKUP = /\b(?:(?=[A-HJ-NP-Z2-9]*\d)[A-HJ-NP-Z2-9]{8}|DEMO\d{4})\b/g;

/** Numeri di telefono (nascosti solo nel salvataggio: servono a `stato_riparazione`). */
const PHONE = /(?:\+|\b00)?\b(?:\d[ .-]?){8,13}\d\b/g;

const STOPWORD = /^(non|ho|mai|la|il|lo|mia|mio|tua|tuo|del|della|di|che|se|serve|servono|chiede|chiedete|dimenticat[oa]|sbagliat[oa]|nuov[oa]|scadut[oa]|ricordo|funziona|bloccat[oa]|cambiat[oa])$/i;

/**
 * Ripulisce un testo del cliente.
 * - `forModel`: va a Claude (codici ritiro conservati: servono a `stato_riparazione`).
 * - `forStorage`: va nel database e nella console (anche i codici ritiro nascosti).
 */
export function sanitize(text: string): { forModel: string; forStorage: string; flags: SensitiveFlag[] } {
  const flags = new Set<SensitiveFlag>();
  let t = text.normalize('NFKC').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, 2000);

  t = t.replace(IMEI, (m) => {
    const digits = m.replace(/\D/g, '');
    if (digits.length !== 15) return m;
    flags.add('imei');
    return `[IMEI nascosto …${digits.slice(-4)}]`;
  });
  const card = maskCardNumbers(t);
  if (card.masked) {
    flags.add('card');
    t = card.text.replace(/•••• •••• •••• \d{4}/g, '[carta nascosta]');
  }
  t = t.replace(SECRET_VALUE, (m, word: string, mid: string, sep: string, value: string) => {
    const hasSep = sep.trim().length > 0;
    if (STOPWORD.test(value) || (!hasSep && !/\d/.test(value))) return m;
    flags.add('secret');
    return `${word}${mid}${sep}[nascosto]`;
  });
  t = t.replace(SERIAL, (m) => {
    flags.add('serial');
    return `[seriale nascosto …${m.slice(-4)}]`;
  });
  const forModel = t;
  const forStorage = t
    .replace(PICKUP, () => {
      flags.add('pickup_code');
      return '[codice]';
    })
    .replace(PHONE, () => {
      flags.add('phone');
      return '[telefono]';
    });
  return { forModel, forStorage, flags: [...flags] };
}

/** Il cliente ha inviato dati che non dobbiamo mai ricevere (password, OTP, carte, codici di sblocco). */
export const isForbiddenData = (flags: SensitiveFlag[]) => flags.includes('secret') || flags.includes('card');

/* ---------------- situazioni che fermano l'agente ---------------- */

const SAFETY =
  /\b(acqua|bagnat[oa]|liquid[oi]|caffè|caffe|vino|birra|mare|piscina|ossidat[oa]|gonfi[oa]|gonfiat[oa]|deformat[oa]|rigonfi|fumo|fuma|fumava|bruciat[oa]|bruciore|odore\s+di\s+bruciato|scott[ao]|surriscald|caldissim[oa]|bollente|scintill|esplo|prende\s+fuoco|fiamm)/i;

export function detectSafety(text: string): boolean {
  return SAFETY.test(text);
}

export const SAFETY_MESSAGE = [
  '⚠️ Per sicurezza fermiamoci qui.',
  '• Spegni il dispositivo e non metterlo in carica.',
  '• Se la batteria è gonfia o il dispositivo è molto caldo: non premerlo, non forarlo e tienilo lontano da cose infiammabili, su una superficie non combustibile.',
  '• Se c’è fumo o odore di bruciato: allontanati e, se serve, chiama il 112.',
  '• Se è entrato un liquido: non asciugarlo con phon o forno e non usare il riso.',
  'Ti passo subito a una persona del negozio: ti dirà come portarlo da noi.',
].join('\n');

const HUMAN = /\b(operatore|operatrice|persona\s+(vera|reale)|essere\s+umano|umano|parlare\s+con\s+(qualcuno|una\s+persona|un\s+tecnico|il\s+negozio|il\s+titolare|calogero)|chiamatemi|mi\s+chiamate|voglio\s+un\s+tecnico)\b/i;
const ANGER = /\b(vergogna|truffa|truffatori|ladri|schifo|incompetenti|denuncia|avvocato|recensione\s+negativa|vaffa|cazz|merda)\b/i;
const DISCOUNT = /\b(sconto|scontare|scontino|prezzo\s+(più|piu)\s+basso|fammi\s+un\s+prezzo|meno\s+caro|trattabile|prezzo\s+migliore)\b/i;

export function wantsHuman(text: string): boolean {
  return HUMAN.test(text);
}

export function isAngry(text: string): boolean {
  if (ANGER.test(text)) return true;
  const letters = text.replace(/[^A-Za-zÀ-ú]/g, '');
  return letters.length >= 20 && letters === letters.toUpperCase() && /!{2,}/.test(text);
}

export function asksDiscount(text: string): boolean {
  return DISCOUNT.test(text) && !/\bstudent/i.test(text);
}

/* ---------------- controlli sulla risposta dell'agente ---------------- */

const EURO = /(?:€\s*(\d{1,5}(?:[.,]\d{1,2})?)|(\d{1,5}(?:[.,]\d{1,2})?)\s*(?:€|euro\b))/gi;
const DURATION = /\b(\d{1,3})\s*(minut[oi]|or[ae]|giorn[oi]|settiman[ae])\b/gi;
const APPLE_CLAIM =
  /(centro\s+(di\s+)?(assistenza|riparazione)\s+autorizzat|autorizzat[oi]\s+(da\s+)?apple|apple\s+authori[sz]ed|partner\s+(ufficiale\s+)?apple|tecnici\s+certificati\s+apple|ricambi\s+(originali\s+)?certificati\s+apple|assistenza\s+ufficiale\s+apple|irp\b)/i;
const APPLE_DISCLAIMER = /non\s+(siamo|è|e'|sono)\s+(un\s+)?(centro|negozio|tecnic)[^.]{0,60}autorizzat[^.]*apple|non\s+(siamo|è)\s+(un\s+)?centro[^.]{0,40}apple/gi;
const ASKS_SECRET =
  /(inviami|mandami|scrivimi|dimmi|comunicami|indicami|fornisci(mi)?|condividi|serve|servirebbe|ho\s+bisogno\s+de?l?)\b[^.?!\n]{0,40}\b(password|codice\s+(di\s+)?sblocco|passcode|otp|codice\s+(di\s+)?verifica|pin|numero\s+(della\s+)?carta|cvv|credenziali|apple\s*id)/i;

export type GuardIssue = 'unverified_price' | 'unverified_time' | 'apple_claim' | 'asks_secret' | 'sensitive_output';

const toCents = (raw: string) => Math.round(Number(raw.replace(',', '.')) * 100);

/**
 * Verifica la risposta prima dell'invio. Prezzi e durate sono ammessi solo se
 * escono dagli strumenti (listino); 10 € è il valore fisso della scratch card.
 */
export function checkReply(
  text: string,
  known: { pricesCents: number[]; minutes: number[] },
): GuardIssue[] {
  const issues = new Set<GuardIssue>();
  const allowed = new Set<number>([1000]);
  for (const p of known.pricesCents) {
    allowed.add(p);
    allowed.add(Math.round(p * 0.85));
    allowed.add(p - 1000);
    allowed.add(Math.round(p * 0.15));
  }
  for (const m of text.matchAll(EURO)) {
    const cents = toCents(m[1] ?? m[2] ?? '0');
    if (![...allowed].some((a) => Math.abs(a - cents) <= 1)) issues.add('unverified_price');
  }
  const minutes = new Set(known.minutes);
  for (const m of text.matchAll(DURATION)) {
    const n = Number(m[1]);
    const unit = m[2]!.toLowerCase();
    const mins = unit.startsWith('minut') ? n : unit.startsWith('or') ? n * 60 : unit.startsWith('giorn') ? n * 1440 : n * 10080;
    // "12 mesi" non è una durata di lavoro; garanzie e finestra 24 ore restano ammesse se arrivano dagli strumenti.
    if (!minutes.has(mins)) issues.add('unverified_time');
  }
  const withoutDisclaimer = text.replace(APPLE_DISCLAIMER, '');
  if (APPLE_CLAIM.test(withoutDisclaimer)) issues.add('apple_claim');
  if (ASKS_SECRET.test(text)) issues.add('asks_secret');
  if (/\b\d{15}\b/.test(text) || maskCardNumbers(text).masked) issues.add('sensitive_output');
  return [...issues];
}

/** Rimuove dati sensibili da un oggetto prima dell'audit (input degli strumenti). */
export function redactForAudit(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (/codice|code|telefono|phone|nome|name/i.test(k)) out[k] = v == null ? v : '[nascosto]';
    else if (typeof v === 'string') out[k] = sanitize(v).forStorage;
    else out[k] = v;
  }
  return out;
}
