/**
 * Stati e categorie condivisi tra API e app.
 * Le chiavi sono in inglese (stabili, usate anche dal gestionale);
 * le etichette sono in italiano e sono l'unico testo mostrato al cliente.
 */

export const DEVICE_CATEGORIES = ['iphone', 'ipad', 'mac', 'watch'] as const;
export type DeviceCategory = (typeof DEVICE_CATEGORIES)[number];
export const DEVICE_CATEGORY_LABELS: Record<DeviceCategory, string> = {
  iphone: 'iPhone',
  ipad: 'iPad',
  mac: 'Mac',
  watch: 'Apple Watch',
};

export const REPAIR_STATUSES = [
  'received',
  'diagnosis',
  'awaiting_approval',
  'awaiting_part',
  'in_repair',
  'testing',
  'ready',
  'delivered',
  'cancelled',
] as const;
export type RepairStatus = (typeof REPAIR_STATUSES)[number];

export const REPAIR_STATUS_LABELS: Record<RepairStatus, string> = {
  received: 'Ricevuta',
  diagnosis: 'Diagnosi',
  awaiting_approval: 'Attesa approvazione',
  awaiting_part: 'Attesa ricambio',
  in_repair: 'In riparazione',
  testing: 'Collaudo',
  ready: 'Pronta',
  delivered: 'Consegnata',
  cancelled: 'Annullata',
};

export const REPAIR_STATUS_DESCRIPTIONS: Record<RepairStatus, string> = {
  received: 'Il tuo dispositivo è in negozio.',
  diagnosis: 'Il tecnico sta verificando il problema.',
  awaiting_approval: 'Il preventivo aspetta la tua risposta.',
  awaiting_part: 'Abbiamo ordinato il ricambio.',
  in_repair: 'Il tecnico ci sta lavorando.',
  testing: 'Stiamo controllando che tutto funzioni.',
  ready: 'Puoi passare a ritirarlo.',
  delivered: 'Riparazione consegnata. Garanzia attiva.',
  cancelled: 'La riparazione è stata annullata.',
};

/** Stati finali: non si riaprono dall'app. */
export const REPAIR_TERMINAL_STATUSES: readonly RepairStatus[] = ['delivered', 'cancelled'];
export const REPAIR_OPEN_STATUSES: readonly RepairStatus[] = REPAIR_STATUSES.filter((s) => !REPAIR_TERMINAL_STATUSES.includes(s));

/** Ordine di avanzamento mostrato nella barra di progresso (senza "annullata"). */
export const REPAIR_PROGRESS: readonly RepairStatus[] = [
  'received',
  'diagnosis',
  'awaiting_approval',
  'awaiting_part',
  'in_repair',
  'testing',
  'ready',
  'delivered',
];

export const SERVICE_MODES = ['in_store', 'home_pickup', 'courier'] as const;
export type ServiceMode = (typeof SERVICE_MODES)[number];
export const SERVICE_MODE_LABELS: Record<ServiceMode, string> = {
  in_store: 'In negozio',
  home_pickup: 'Ritiro e consegna a domicilio',
  courier: 'Spedizione con corriere',
};

export const PROBLEM_CATEGORIES = [
  'screen',
  'battery',
  'charging',
  'camera',
  'audio',
  'buttons',
  'water',
  'software',
  'connectivity',
  'other',
] as const;
export type ProblemCategory = (typeof PROBLEM_CATEGORIES)[number];
export const PROBLEM_CATEGORY_LABELS: Record<ProblemCategory, string> = {
  screen: 'Schermo rotto o non funziona',
  battery: 'Batteria che dura poco',
  charging: 'Non si ricarica',
  camera: 'Fotocamera',
  audio: 'Audio, microfono o altoparlante',
  buttons: 'Tasti',
  water: 'Contatto con liquidi',
  software: 'Lento, si blocca, aggiornamenti',
  connectivity: 'Wi-Fi, Bluetooth, rete',
  other: 'Altro',
};

export const BOOKING_STATUSES = ['requested', 'confirmed', 'cancelled', 'completed'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  requested: 'In attesa di conferma',
  confirmed: 'Confermata',
  cancelled: 'Annullata',
  completed: 'Completata',
};

export const PART_TIERS = ['economy', 'premium', 'original'] as const;
export type PartTier = (typeof PART_TIERS)[number];
export const PART_TIER_LABELS: Record<PartTier, string> = {
  economy: 'Economy',
  premium: 'Premium',
  original: 'Originale',
};
export const PART_TIER_DESCRIPTIONS: Record<PartTier, string> = {
  economy:
    'Ricambio compatibile di fascia base. Costa meno; resa e durata possono essere inferiori. iOS può segnalarlo come parte non originale.',
  premium:
    'Ricambio compatibile di alta qualità, con resa vicina all\u2019originale. iOS può segnalarlo come parte non originale.',
  original: 'Ricambio originale del produttore. La scelta più fedele al dispositivo nuovo.',
};
export const DOWNGRADE_NOTE =
  'Attenzione: questo ricambio usa un pannello LCD al posto dell\u2019OLED originale. Colori meno intensi, neri meno profondi e consumo batteria più alto.';

export const QUOTE_STATUSES = ['pending', 'approved', 'rejected', 'expired', 'superseded'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];
export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  pending: 'Da approvare',
  approved: 'Approvato',
  rejected: 'Rifiutato',
  expired: 'Scaduto',
  superseded: 'Sostituito da una nuova versione',
};

export const QUOTE_LINE_KINDS = ['part', 'labor', 'discount'] as const;
export type QuoteLineKind = (typeof QUOTE_LINE_KINDS)[number];

export const PAYMENT_PURPOSES = ['repair', 'deposit', 'subscription'] as const;
export type PaymentPurpose = (typeof PAYMENT_PURPOSES)[number];

export const PAYMENT_STATUSES = [
  'requires_confirmation',
  'processing',
  'succeeded',
  'failed',
  'refunded',
  'cancelled',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  requires_confirmation: 'Da completare',
  processing: 'In elaborazione',
  succeeded: 'Pagato',
  failed: 'Non riuscito',
  refunded: 'Rimborsato',
  cancelled: 'Annullato',
};

export const BILLING_INTERVALS = ['month', 'year'] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];
export const BILLING_INTERVAL_LABELS: Record<BillingInterval, string> = {
  month: 'Mensile',
  year: 'Annuale',
};

export const SUBSCRIPTION_STATUSES = ['incomplete', 'active', 'past_due', 'suspended', 'cancelled'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];
export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  incomplete: 'In attivazione',
  active: 'Attivo',
  past_due: 'Pagamento da regolarizzare',
  suspended: 'Sospeso',
  cancelled: 'Cancellato',
};

/** Categorie presenti dalla Fase 1 (migrazione 0001). */
export const NOTIFICATION_CATEGORIES_PHASE_1 = ['bookings', 'repairs', 'payments', 'plans', 'support', 'health', 'requests', 'offers'] as const;
export const NOTIFICATION_CATEGORIES = [...NOTIFICATION_CATEGORIES_PHASE_1, 'organization'] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  bookings: 'Prenotazioni',
  repairs: 'Riparazioni',
  payments: 'Pagamenti',
  plans: 'Piani',
  support: 'Assistenza',
  health: 'Salute dispositivi',
  requests: 'Avvisi richiesti',
  offers: 'Offerte',
  organization: 'Famiglia e azienda',
};

/** Tipi presenti dalla Fase 1 (migrazione 0001). */
export const NOTIFICATION_TYPES_PHASE_1 = [
  'booking.confirmed',
  'booking.reminder',
  'booking.changed',
  'repair.received',
  'repair.status',
  'quote.ready',
  'repair.part_arrived',
  'repair.delayed',
  'repair.ready',
  'repair.pickup_reminder',
  'payment.succeeded',
  'payment.failed',
  'subscription.renewal',
  'subscription.suspended',
  'benefit.expiring',
  'support.reply',
  'marketing.offer',
] as const;
export const NOTIFICATION_TYPES = [...NOTIFICATION_TYPES_PHASE_1, 'org.member_joined', 'approval.requested', 'approval.decided'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const CONSENT_KINDS = ['service_notifications', 'marketing', 'ai_processing', 'remote_assistance'] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];
export const CONSENT_LABELS: Record<ConsentKind, { label: string; description: string }> = {
  service_notifications: {
    label: 'Notifiche di servizio',
    description: 'Aggiornamenti su prenotazioni, riparazioni, pagamenti e piano. Consigliate.',
  },
  marketing: {
    label: 'Offerte e novità',
    description: 'Al massimo due messaggi al mese, solo su prodotti adatti ai tuoi dispositivi.',
  },
  ai_processing: {
    label: 'Diagnosi con intelligenza artificiale',
    description: 'La descrizione del problema e le risposte ai test guidati vengono analizzate da un modello AI tramite i nostri server. Seriale, IMEI e dati di pagamento non vengono mai inviati.',
  },
  remote_assistance: {
    label: 'Assistenza remota',
    description: 'Permette al tecnico di guidarti in video o con la condivisione schermo, solo quando lo avvii tu.',
  },
};

export const DOCUMENT_KINDS = [
  'invoice',
  'receipt',
  'warranty',
  'quote',
  'plan_contract',
  'consent',
  'device_document',
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  invoice: 'Fattura',
  receipt: 'Ricevuta',
  warranty: 'Garanzia',
  quote: 'Preventivo',
  plan_contract: 'Contratto piano',
  consent: 'Consenso',
  device_document: 'Documento dispositivo',
};

export const TICKET_STATUSES = ['open', 'waiting_customer', 'waiting_shop', 'closed'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Aperto',
  waiting_customer: 'Ti abbiamo risposto',
  waiting_shop: 'In attesa del negozio',
  closed: 'Chiuso',
};

export const TICKET_CATEGORIES = ['repair', 'device_help', 'plan', 'payment', 'other'] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];
export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  repair: 'Riparazione',
  device_help: 'Aiuto con il dispositivo',
  plan: 'Piano assistenza',
  payment: 'Pagamenti',
  other: 'Altro',
};

export const ORG_KINDS = ['family', 'business'] as const;
export type OrgKind = (typeof ORG_KINDS)[number];

export const MEMBERSHIP_ROLES = ['owner', 'admin', 'member', 'employee'] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export const PLATFORMS = ['ios', 'android', 'web'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const OTP_CHANNELS = ['email', 'sms'] as const;
export type OtpChannel = (typeof OTP_CHANNELS)[number];

export const OTP_PURPOSES = ['login', 'verify_phone', 'reauth'] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];

export const IDENTITY_PROVIDERS = ['apple', 'google'] as const;
export type IdentityProvider = (typeof IDENTITY_PROVIDERS)[number];

/* ---------------- Fase 2 · Diagnosi AI ---------------- */

/** questions = test guidati da fare; done = risultato pronto; handoff = passata a un tecnico. */
export const DIAGNOSIS_STATUSES = ['questions', 'done', 'handoff'] as const;
export type DiagnosisStatus = (typeof DIAGNOSIS_STATUSES)[number];

export const DIAGNOSIS_ANSWERS = ['yes', 'no', 'unsure'] as const;
export type DiagnosisAnswer = (typeof DIAGNOSIS_ANSWERS)[number];
export const DIAGNOSIS_ANSWER_LABELS: Record<DiagnosisAnswer, string> = { yes: 'Sì', no: 'No', unsure: 'Non so' };

export const LIKELIHOODS = ['high', 'medium', 'low'] as const;
export type Likelihood = (typeof LIKELIHOODS)[number];
export const LIKELIHOOD_LABELS: Record<Likelihood, string> = { high: 'Molto probabile', medium: 'Possibile', low: 'Poco probabile' };

/** Testo obbligatorio accanto a ogni risposta prodotta da un modello (AI Act, art. 50). */
export const AI_DISCLOSURE = 'Risposta generata con AI. Non sostituisce la verifica del tecnico in negozio.';

/* ---------------- Fase 2 · Famiglia e azienda ---------------- */

export const ORG_KIND_LABELS: Record<OrgKind, string> = { family: 'Famiglia', business: 'Azienda' };

export const MEMBERSHIP_ROLE_LABELS: Record<MembershipRole, string> = {
  owner: 'Titolare',
  admin: 'Amministratore',
  member: 'Familiare',
  employee: 'Dipendente',
};

/** Ruoli che si possono assegnare con un invito (il titolare è uno solo). */
export const INVITABLE_ROLES = ['admin', 'member', 'employee'] as const;
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];
export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  pending: 'In attesa',
  approved: 'Approvata',
  rejected: 'Non approvata',
  cancelled: 'Annullata',
};
