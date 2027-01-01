import { z } from 'zod';
import {
  BILLING_INTERVALS,
  CONSENT_KINDS,
  DEVICE_CATEGORIES,
  IDENTITY_PROVIDERS,
  OTP_CHANNELS,
  OTP_PURPOSES,
  PART_TIERS,
  PAYMENT_PURPOSES,
  PLATFORMS,
  PROBLEM_CATEGORIES,
  QUOTE_LINE_KINDS,
  REPAIR_STATUSES,
  SERVICE_MODES,
  TICKET_CATEGORIES,
  DOCUMENT_KINDS,
  DIAGNOSIS_ANSWERS,
  ORG_KINDS,
  INVITABLE_ROLES,
} from './enums';

/**
 * Schemi di validazione delle richieste. L'API li applica a ogni endpoint;
 * l'app li usa per validare i moduli prima dell'invio.
 */

const trimmed = (max: number) => z.string().trim().min(1).max(max);
const id = z.string().regex(/^[A-Za-z0-9-]{1,64}$/, 'Identificativo non valido');
const isoDate = z.iso.date();
const isoDateTime = z.iso.datetime({ offset: true });

export const DeviceInfoSchema = z.object({
  name: trimmed(80),
  platform: z.enum(PLATFORMS),
});

export const EmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email('Email non valida'));
export const PasswordSchema = z
  .string()
  .min(10, 'Almeno 10 caratteri')
  .max(200)
  .refine((v) => /[A-Za-z]/.test(v) && /[0-9]/.test(v), 'Usa lettere e numeri');
/** Numero italiano o internazionale in formato E.164 (es. +393331234567). */
export const PhoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s.-]/g, ''))
  .transform((v) => (v.startsWith('00') ? '+' + v.slice(2) : v.startsWith('+') ? v : '+39' + v))
  .pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/, 'Numero di telefono non valido'));

export const RegisterSchema = z.object({
  email: EmailSchema,
  password: PasswordSchema,
  fullName: trimmed(120),
  device: DeviceInfoSchema,
  consents: z
    .object({
      marketing: z.boolean().default(false),
      aiProcessing: z.boolean().default(false),
    })
    .default({ marketing: false, aiProcessing: false }),
  acceptedTermsVersion: trimmed(20),
});

export const LoginSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1).max(200),
  device: DeviceInfoSchema,
});

export const OtpRequestSchema = z.object({
  channel: z.enum(OTP_CHANNELS),
  destination: z.string().trim().min(3).max(254),
  purpose: z.enum(OTP_PURPOSES).default('login'),
});

export const OtpVerifySchema = z.object({
  challengeId: id,
  code: z.string().regex(/^[0-9]{6}$/, 'Il codice ha 6 cifre'),
  device: DeviceInfoSchema.optional(),
});

export const OAuthSchema = z.object({
  provider: z.enum(IDENTITY_PROVIDERS),
  idToken: z.string().min(20).max(5000),
  nonce: z.string().max(200).optional(),
  fullName: z.string().trim().max(120).optional(),
  device: DeviceInfoSchema,
});

export const RefreshSchema = z.object({ refreshToken: z.string().min(20).max(200) });

export const ProfileUpdateSchema = z.object({
  fullName: trimmed(120).optional(),
  seniorMode: z.boolean().optional(),
});

export const PhoneStartSchema = z.object({ phone: PhoneSchema });

export const DeviceCreateSchema = z.object({
  category: z.enum(DEVICE_CATEGORIES),
  model: trimmed(80),
  capacityGb: z.number().int().positive().max(16384).optional(),
  color: z.string().trim().max(40).optional(),
  nickname: z.string().trim().max(40).optional(),
  serial: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{8,14}$/, 'Seriale non valido')
    .optional(),
  imei: z
    .string()
    .trim()
    .transform((v) => v.replace(/\s/g, ''))
    .pipe(z.string().regex(/^[0-9]{15}$/, 'IMEI di 15 cifre'))
    .optional(),
  purchaseDate: isoDate.optional(),
  isPrimary: z.boolean().optional(),
});

export const DeviceUpdateSchema = z.object({
  nickname: z.string().trim().max(40).nullable().optional(),
  color: z.string().trim().max(40).optional(),
  isPrimary: z.boolean().optional(),
});

export const SlotsQuerySchema = z.object({
  locationId: id,
  serviceMode: z.enum(SERVICE_MODES).default('in_store'),
  from: isoDate.optional(),
  days: z.coerce.number().int().min(1).max(21).default(7),
});

export const EstimateQuerySchema = z.object({
  deviceId: id,
  problemCategory: z.enum(PROBLEM_CATEGORIES),
});

export const BookingCreateSchema = z.object({
  deviceId: id,
  problemCategory: z.enum(PROBLEM_CATEGORIES),
  problemDescription: z.string().trim().max(1000).default(''),
  locationId: id,
  serviceMode: z.enum(SERVICE_MODES),
  slotId: z.string().min(1).max(120),
});

export const BookingUpdateSchema = z.object({
  slotId: z.string().min(1).max(120),
});

export const QuoteDecisionSchema = z.object({
  quoteVersion: z.number().int().positive(),
  decision: z.enum(['approve', 'reject']),
  reason: z.string().trim().max(500).optional(),
});

/** Codice stampato sulla ricevuta del gestionale (8 caratteri, trattino facoltativo). */
export const RepairLinkSchema = z.object({ code: z.string().trim().min(8).max(12) });
export type RepairLinkInput = z.infer<typeof RepairLinkSchema>;

export const DelegateSchema = z.object({
  name: trimmed(80),
});

export const PaymentIntentSchema = z.object({
  purpose: z.enum(PAYMENT_PURPOSES),
  referenceId: id,
  idempotencyKey: z.string().regex(/^[A-Za-z0-9-]{16,80}$/, 'Chiave di idempotenza non valida'),
});

export const DemoPaymentConfirmSchema = z.object({
  outcome: z.enum(['success', 'failure']).default('success'),
});

export const SubscriptionCreateSchema = z.object({
  planCode: z.string().regex(/^[a-z_]{2,40}$/),
  interval: z.enum(BILLING_INTERVALS),
  deviceIds: z.array(id).min(1).max(20),
  acceptedTermsVersion: trimmed(20),
});

export const TicketCreateSchema = z.object({
  subject: trimmed(120),
  category: z.enum(TICKET_CATEGORIES),
  message: trimmed(4000),
  deviceId: id.optional(),
  repairId: id.optional(),
});

export const TicketMessageSchema = z.object({ body: trimmed(4000) });
export const TicketRatingSchema = z.object({ rating: z.number().int().min(1).max(5), comment: z.string().max(500).optional() });

export const DiagnosisStartSchema = z.object({
  deviceId: id,
  description: z.string().trim().min(5, 'Descrivi il problema in poche parole').max(1000),
});

export const DiagnosisAnswersSchema = z.object({
  answers: z
    .array(z.object({ questionId: z.string().regex(/^[a-z0-9_]{1,40}$/), answer: z.enum(DIAGNOSIS_ANSWERS) }))
    .min(1)
    .max(12),
});

const euroCents = z.number().int().min(0).max(10_000_000);

export const OrgCreateSchema = z.object({ kind: z.enum(ORG_KINDS), name: trimmed(80) });
export const OrgUpdateSchema = z.object({
  name: trimmed(80).optional(),
  /** null = nessun budget mensile. */
  monthlyBudgetCents: euroCents.nullable().optional(),
});
export const OrgInviteSchema = z.object({
  /** Come chiamare la persona invitata, es. "Nonna Anna". Solo per riconoscere l'invito. */
  label: trimmed(60),
  role: z.enum(INVITABLE_ROLES),
  canApproveQuotes: z.boolean().default(false),
  spendingLimitCents: euroCents.nullable().default(null),
});
export const InviteAcceptSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4}-?[A-Z0-9]{4}$/, 'Codice non valido') });
export const MemberUpdateSchema = z.object({
  role: z.enum(INVITABLE_ROLES).optional(),
  canApproveQuotes: z.boolean().optional(),
  spendingLimitCents: euroCents.nullable().optional(),
});
export const OrgDeviceAddSchema = z.object({ deviceId: id, assignedMemberId: id.nullable().optional() });
export const OrgDeviceAssignSchema = z.object({ assignedMemberId: id.nullable() });
export const ApprovalDecisionSchema = z.object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().max(300).optional() });

export const ConsentUpdateSchema = z.object({
  kind: z.enum(CONSENT_KINDS),
  granted: z.boolean(),
});

export const PushTokenSchema = z.object({
  token: z.string().min(10).max(300),
  platform: z.enum(PLATFORMS),
});

export const AccountDeleteSchema = z
  .object({
    confirm: z.literal('ELIMINA'),
    password: z.string().max(200).optional(),
    otpChallengeId: id.optional(),
    otpCode: z.string().regex(/^[0-9]{6}$/).optional(),
  })
  .refine((v) => !!v.password || (!!v.otpChallengeId && !!v.otpCode), {
    message: 'Conferma con password o codice',
  });

/* ------------------------------------------------------------------ */
/* Integrazione gestionale (in ingresso, firmata HMAC)                 */
/* ------------------------------------------------------------------ */

export const GestionaleRepairUpsertSchema = z.object({
  ref: trimmed(64),
  code: trimmed(32),
  customerId: id,
  deviceId: id,
  bookingId: id.optional(),
  status: z.enum(REPAIR_STATUSES),
  problemSummary: trimmed(500),
  technicianName: z.string().trim().max(80).optional(),
  estimatedReadyAt: isoDateTime.optional(),
  intakeAt: isoDateTime,
});

export const GestionaleRepairEventSchema = z.object({
  eventId: trimmed(100),
  status: z.enum(REPAIR_STATUSES),
  occurredAt: isoDateTime,
  publicNote: z.string().trim().max(1000).optional(),
  technicianName: z.string().trim().max(80).optional(),
  estimatedReadyAt: isoDateTime.optional(),
  partArrived: z.boolean().optional(),
  photos: z
    .array(z.object({ url: z.url(), caption: z.string().max(120).optional(), stage: z.enum(['before', 'after']) }))
    .max(10)
    .optional(),
});

export const GestionaleQuoteSchema = z.object({
  version: z.number().int().positive(),
  validUntil: isoDateTime,
  notes: z.string().trim().max(1000).optional(),
  lines: z
    .array(
      z.object({
        kind: z.enum(QUOTE_LINE_KINDS),
        description: trimmed(200),
        partTier: z.enum(PART_TIERS).optional(),
        qty: z.number().int().min(1).max(20).default(1),
        unitPriceCents: z.number().int().min(-1_000_000).max(1_000_000),
        isDowngrade: z.boolean().default(false),
        warrantyMonths: z.number().int().min(0).max(36).optional(),
      }),
    )
    .min(1)
    .max(30),
});

export const GestionalePriceListSchema = z.object({
  listVersion: trimmed(40),
  items: z
    .array(
      z.object({
        sku: trimmed(60),
        deviceCategory: z.enum(DEVICE_CATEGORIES),
        modelMatch: trimmed(80),
        problemCategory: z.enum(PROBLEM_CATEGORIES),
        repairType: trimmed(120),
        partTier: z.enum(PART_TIERS).nullable(),
        priceCents: z.number().int().min(0).max(1_000_000),
        durationMinutes: z.number().int().min(5).max(60 * 24 * 14),
        warrantyMonths: z.number().int().min(0).max(36),
        isDowngrade: z.boolean().default(false),
        active: z.boolean().default(true),
      }),
    )
    .max(5000),
});

export const GestionaleDocumentSchema = z.object({
  ref: trimmed(64),
  customerId: id,
  deviceId: id.optional(),
  repairRef: z.string().max(64).optional(),
  kind: z.enum(DOCUMENT_KINDS),
  title: trimmed(160),
  issuedAt: isoDateTime,
  mime: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
  contentBase64: z.string().max(14_000_000),
});

export const GestionaleTicketMessageSchema = z.object({
  body: trimmed(4000),
  authorName: trimmed(80),
  closeTicket: z.boolean().optional(),
});

export const GestionalePickupVerifySchema = z.object({ code: z.string().trim().toUpperCase().min(6).max(20) });

export const GestionaleInStorePaymentSchema = z.object({
  paymentRef: trimmed(64),
  amountCents: z.number().int().positive().max(10_000_000),
  paidAt: isoDateTime,
  method: z.enum(['card', 'cash', 'bank_transfer', 'other']),
});

export const GestionaleBatteryReadingSchema = z.object({
  deviceId: id,
  healthPct: z.number().int().min(0).max(100),
  cycleCount: z.number().int().min(0).max(10000).optional(),
  measuredAt: isoDateTime,
});

export type RegisterInput = z.infer<typeof RegisterSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
export type OtpRequestInput = z.input<typeof OtpRequestSchema>;
export type OtpVerifyInput = z.infer<typeof OtpVerifySchema>;
export type OAuthInput = z.infer<typeof OAuthSchema>;
export type DeviceInfo = z.infer<typeof DeviceInfoSchema>;
export type DeviceCreateInput = z.input<typeof DeviceCreateSchema>;
export type DeviceUpdateInput = z.infer<typeof DeviceUpdateSchema>;
export type BookingCreateInput = z.input<typeof BookingCreateSchema>;
export type QuoteDecisionInput = z.infer<typeof QuoteDecisionSchema>;
export type PaymentIntentInput = z.infer<typeof PaymentIntentSchema>;
export type SubscriptionCreateInput = z.infer<typeof SubscriptionCreateSchema>;
export type TicketCreateInput = z.infer<typeof TicketCreateSchema>;
export type DiagnosisStartInput = z.infer<typeof DiagnosisStartSchema>;
export type DiagnosisAnswersInput = z.infer<typeof DiagnosisAnswersSchema>;
export type OrgCreateInput = z.infer<typeof OrgCreateSchema>;
export type OrgUpdateInput = z.infer<typeof OrgUpdateSchema>;
export type OrgInviteInput = z.input<typeof OrgInviteSchema>;
export type MemberUpdateInput = z.infer<typeof MemberUpdateSchema>;
export type ApprovalDecisionInput = z.infer<typeof ApprovalDecisionSchema>;
export type ConsentUpdateInput = z.infer<typeof ConsentUpdateSchema>;
export type ProfileUpdateInput = z.infer<typeof ProfileUpdateSchema>;
export type GestionaleRepairUpsert = z.infer<typeof GestionaleRepairUpsertSchema>;
export type GestionaleRepairEvent = z.infer<typeof GestionaleRepairEventSchema>;
export type GestionaleQuote = z.input<typeof GestionaleQuoteSchema>;
export type GestionalePriceList = z.input<typeof GestionalePriceListSchema>;
export type GestionaleDocument = z.infer<typeof GestionaleDocumentSchema>;
