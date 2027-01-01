import type {
  BillingInterval,
  BookingStatus,
  ConsentKind,
  DeviceCategory,
  DocumentKind,
  IdentityProvider,
  NotificationCategory,
  NotificationType,
  PartTier,
  PaymentPurpose,
  PaymentStatus,
  Platform,
  ProblemCategory,
  QuoteLineKind,
  QuoteStatus,
  RepairStatus,
  ServiceMode,
  SubscriptionStatus,
  TicketCategory,
  TicketStatus,
  DiagnosisAnswer,
  DiagnosisStatus,
  Likelihood,
  ApprovalStatus,
  MembershipRole,
  OrgKind,
} from './enums';

/**
 * Forme delle risposte dell'API. Tutti gli importi sono in centesimi di euro,
 * IVA inclusa per i privati, e arrivano sempre dal backend.
 */

export interface MetaDTO {
  apiVersion: string;
  demoMode: boolean;
  paymentsMode: 'demo' | 'stripe' | 'off';
  /** Funzioni attive su questo server: l'app nasconde le altre. */
  features: {
    bookings: boolean;
    payments: boolean;
    supportChat: boolean;
    aiDiagnosis: boolean;
    linkRepairByCode: boolean;
    smsVerification: boolean;
  };
  shopName: string;
  disclaimer: string;
  supportPhone: string;
  termsVersion: string;
  /** Solo in modalità demo: account di prova creato dal seed. */
  demoAccount?: { email: string; password: string };
}

export interface MeDTO {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  phoneVerified: boolean;
  seniorMode: boolean;
  hasPassword: boolean;
  identities: IdentityProvider[];
  createdAt: string;
}

export interface AuthResultDTO {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: MeDTO;
}

export interface OtpChallengeDTO {
  challengeId: string;
  expiresAt: string;
  destinationMasked: string;
  /** Solo in modalità demo: il codice viene mostrato perché non parte nessun SMS/email. */
  demoCode?: string;
}

export interface BatteryReadingDTO {
  healthPct: number;
  cycleCount: number | null;
  measuredAt: string;
  source: 'shop' | 'customer';
}

export interface WarrantyDTO {
  kind: 'apple' | 'shop';
  label: string;
  until: string;
  active: boolean;
  daysLeft: number;
}

export interface DeviceDTO {
  id: string;
  category: DeviceCategory;
  categoryLabel: string;
  model: string;
  capacityGb: number | null;
  color: string | null;
  nickname: string | null;
  serialMasked: string | null;
  imeiMasked: string | null;
  purchaseDate: string | null;
  isPrimary: boolean;
  battery: BatteryReadingDTO | null;
  warranties: WarrantyDTO[];
  coveredBy: { subscriptionId: string; planName: string } | null;
  activeRepairId: string | null;
}

export interface DevicePassportDTO extends DeviceDTO {
  batteryHistory: BatteryReadingDTO[];
  repairs: RepairSummaryDTO[];
  documents: DocumentDTO[];
  totalSpentCents: number;
}

export interface RepairSummaryDTO {
  id: string;
  code: string;
  status: RepairStatus;
  statusLabel: string;
  statusDescription: string;
  device: { id: string; model: string; category: DeviceCategory };
  problemSummary: string;
  intakeAt: string;
  estimatedReadyAt: string | null;
  completedAt: string | null;
  needsAction: boolean;
}

export interface RepairPhotoDTO {
  id: string;
  url: string;
  caption: string | null;
  stage: 'before' | 'after';
}

export interface RepairEventDTO {
  id: string;
  status: RepairStatus;
  statusLabel: string;
  occurredAt: string;
  note: string | null;
  technicianName: string | null;
  photos: RepairPhotoDTO[];
}

export interface QuoteLineDTO {
  kind: QuoteLineKind;
  description: string;
  partTier: PartTier | null;
  partTierLabel: string | null;
  partTierDescription: string | null;
  qty: number;
  unitPriceCents: number;
  totalCents: number;
  isDowngrade: boolean;
  downgradeNote: string | null;
}

export interface QuoteDTO {
  id: string;
  repairId: string;
  version: number;
  status: QuoteStatus;
  statusLabel: string;
  lines: QuoteLineDTO[];
  totalCents: number;
  vatIncluded: boolean;
  validUntil: string;
  decidedAt: string | null;
  notes: string | null;
  canDecide: boolean;
  /** Richiesta di approvazione al responsabile della famiglia o azienda, se c'è. */
  approval: QuoteApprovalDTO | null;
}

export interface PaymentDTO {
  id: string;
  purpose: PaymentPurpose;
  amountCents: number;
  status: PaymentStatus;
  statusLabel: string;
  provider: 'demo' | 'stripe' | 'in_store';
  createdAt: string;
  receiptDocumentId: string | null;
}

export interface RepairDTO extends RepairSummaryDTO {
  technicianName: string | null;
  events: RepairEventDTO[];
  quote: QuoteDTO | null;
  payments: PaymentDTO[];
  documents: DocumentDTO[];
  amountDueCents: number;
  canPayInApp: boolean;
  pickup: {
    available: boolean;
    code: string | null;
    qrPayload: string | null;
    delegateName: string | null;
  };
}

export interface LocationDTO {
  id: string;
  name: string;
  address: string;
  phone: string;
  openingHours: string[];
  serviceModes: ServiceMode[];
}

export interface SlotDTO {
  id: string;
  locationId: string;
  serviceMode: ServiceMode;
  startsAt: string;
  endsAt: string;
}

export interface PriceOptionDTO {
  tier: PartTier | null;
  tierLabel: string | null;
  tierDescription: string | null;
  repairType: string;
  priceCents: number;
  durationMinutes: number;
  warrantyMonths: number;
  isDowngrade: boolean;
}

export interface PriceEstimateDTO {
  available: boolean;
  minCents: number | null;
  maxCents: number | null;
  options: PriceOptionDTO[];
  listVersion: string | null;
  note: string;
}

export interface BookingDTO {
  id: string;
  status: BookingStatus;
  statusLabel: string;
  device: { id: string; model: string; category: DeviceCategory };
  location: LocationDTO;
  serviceMode: ServiceMode;
  serviceModeLabel: string;
  startsAt: string;
  endsAt: string;
  problemCategory: ProblemCategory;
  problemLabel: string;
  problemDescription: string;
  estimate: PriceEstimateDTO | null;
  checklist: string[];
  canModify: boolean;
  canCancel: boolean;
}

export interface PlanBenefitDTO {
  code: string;
  label: string;
  detail: string;
  perYear: number | null;
  capCents: number | null;
}

export interface PlanDTO {
  id: string;
  code: string;
  name: string;
  tagline: string;
  monthlyCents: number;
  yearlyCents: number;
  maxDevices: number;
  isAddon: boolean;
  benefits: PlanBenefitDTO[];
  legalNote: string;
}

export interface SubscriptionDTO {
  id: string;
  plan: PlanDTO;
  interval: BillingInterval;
  priceCents: number;
  status: SubscriptionStatus;
  statusLabel: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  devices: { id: string; model: string }[];
  benefitsUsage: { code: string; label: string; used: number; limit: number | null; expiresAt: string | null }[];
  pendingPaymentId: string | null;
}

export interface PaymentIntentDTO {
  paymentId: string;
  amountCents: number;
  currency: 'EUR';
  status: PaymentStatus;
  provider: 'demo' | 'stripe';
  description: string;
  /** Solo con Stripe: segreto per PaymentSheet (Apple Pay / Google Pay / carta). */
  clientSecret: string | null;
  demo: boolean;
}

export interface DocumentDTO {
  id: string;
  kind: DocumentKind;
  kindLabel: string;
  title: string;
  issuedAt: string;
  deviceId: string | null;
  repairId: string | null;
  sizeBytes: number;
  mime: string;
}

export interface SignedLinkDTO {
  url: string;
  expiresAt: string;
}

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  category: NotificationCategory;
  title: string;
  body: string;
  deepLink: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface TicketDTO {
  id: string;
  subject: string;
  category: TicketCategory;
  status: TicketStatus;
  statusLabel: string;
  createdAt: string;
  updatedAt: string;
  lastMessagePreview: string;
  unreadForCustomer: boolean;
  rating: number | null;
}

export interface TicketMessageDTO {
  id: string;
  authorKind: 'customer' | 'staff' | 'system';
  authorName: string;
  body: string;
  createdAt: string;
}

export interface TicketDetailDTO extends TicketDTO {
  messages: TicketMessageDTO[];
}

export interface ConsentDTO {
  kind: ConsentKind;
  label: string;
  description: string;
  granted: boolean;
  updatedAt: string | null;
}

export interface SessionDTO {
  id: string;
  deviceName: string;
  platform: Platform;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

export interface HomeDTO {
  firstName: string;
  primaryDevice: DeviceDTO | null;
  activeRepair: RepairSummaryDTO | null;
  nextBooking: BookingDTO | null;
  subscription: SubscriptionDTO | null;
  unreadNotifications: number;
  nextCheck: { label: string; dueDate: string } | null;
  deviceCount: number;
}

export interface Paginated<T> {
  items: T[];
  nextCursor: string | null;
}

export interface DiagnosisQuestionDTO {
  id: string;
  text: string;
  /** Come fare il test, in parole semplici. */
  how: string | null;
  answer: DiagnosisAnswer | null;
}

export interface DiagnosisCauseDTO {
  title: string;
  explanation: string;
  likelihood: Likelihood;
  likelihoodLabel: string;
}

export interface DiagnosisResultDTO {
  summary: string;
  causes: DiagnosisCauseDTO[];
  /** Cose sicure che il cliente può provare da solo. */
  tips: string[];
  safetyWarning: string | null;
  /** 0-100. Sotto la soglia la diagnosi passa a un tecnico. */
  confidencePct: number;
  confidenceLabel: string;
  needsShopCheck: boolean;
  /** Prezzi solo dal listino del negozio, mai dal modello. */
  estimate: PriceEstimateDTO | null;
  nextStep: 'book' | 'handoff';
}

export interface DiagnosisDTO {
  id: string;
  status: DiagnosisStatus;
  device: { id: string; model: string; category: DeviceCategory };
  description: string;
  problemCategory: ProblemCategory | null;
  problemLabel: string | null;
  questions: DiagnosisQuestionDTO[];
  result: DiagnosisResultDTO | null;
  /** Testo AI Act da mostrare sempre accanto al risultato. */
  disclosure: string;
  /** true quando risponde il motore simulato della demo, non un modello vero. */
  simulated: boolean;
  ticketId: string | null;
  createdAt: string;
}

/* ---------------- Famiglia e azienda ---------------- */

export interface OrgSummaryDTO {
  id: string;
  kind: OrgKind;
  kindLabel: string;
  name: string;
  myRole: MembershipRole;
  myRoleLabel: string;
  isAdmin: boolean;
  memberCount: number;
  /** Solo per titolare e amministratori. */
  pendingApprovals: number;
}

export interface OrgMemberDTO {
  id: string;
  name: string;
  role: MembershipRole;
  roleLabel: string;
  canApproveQuotes: boolean;
  /** Limite per singolo preventivo; null = nessun limite. */
  spendingLimitCents: number | null;
  isMe: boolean;
  joinedAt: string;
}

export interface OrgInviteDTO {
  id: string;
  label: string;
  role: MembershipRole;
  roleLabel: string;
  expiresAt: string;
  /** Presente solo nella risposta di creazione: poi non è più recuperabile. */
  code: string | null;
  link: string | null;
}

export interface OrgDeviceDTO {
  id: string;
  model: string;
  category: DeviceCategory;
  assignedMemberId: string | null;
  assignedName: string | null;
  ownedByMe: boolean;
}

export interface ApprovalDTO {
  id: string;
  status: ApprovalStatus;
  statusLabel: string;
  reasonLabel: string;
  amountCents: number;
  repairId: string;
  repairCode: string;
  deviceModel: string;
  requestedByName: string;
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
  canDecide: boolean;
}

export interface OrgDetailDTO extends OrgSummaryDTO {
  monthlyBudgetCents: number | null;
  /** Spesa approvata nel mese in corso (ora di Roma); solo per gli amministratori. */
  spentThisMonthCents: number | null;
  members: OrgMemberDTO[];
  invites: OrgInviteDTO[];
  devices: OrgDeviceDTO[];
  approvals: ApprovalDTO[];
  myPermissions: { canApproveQuotes: boolean; spendingLimitCents: number | null };
}

/** Stato della richiesta al responsabile, mostrato sul preventivo. */
export interface QuoteApprovalDTO {
  id: string;
  status: ApprovalStatus;
  statusLabel: string;
  reasonLabel: string;
  note: string | null;
}

export interface ApiErrorDTO {
  error: {
    code:
      | 'bad_request'
      | 'validation'
      | 'unauthorized'
      | 'forbidden'
      | 'not_found'
      | 'conflict'
      | 'rate_limited'
      | 'not_enabled'
      | 'internal';
    message: string;
    details?: unknown;
  };
}
