import type { ProblemCategory, ServiceMode, SlotDTO } from '@bottega/shared';

export interface BookingRequest {
  bookingId: string;
  customerId: string;
  customerName: string;
  deviceId: string;
  deviceModel: string;
  locationId: string;
  serviceMode: ServiceMode;
  slotId: string;
  problemCategory: ProblemCategory;
  problemDescription: string;
}

export interface BookingResult {
  ref: string;
  status: 'confirmed' | 'requested';
  startsAt: string;
  endsAt: string;
}

/**
 * Chiamate dall'API verso il gestionale del negozio. Le prenotazioni sono
 * sincrone (serve la conferma dello slot); il resto passa dalla outbox con
 * tentativi ripetuti.
 */
/** Scheda riparazione letta dal gestionale, solo con i campi visibili al cliente. */
export interface SchedaGestionale {
  id: string;
  numero: number;
  codice_app: string;
  created_at: string;
  updated_at: string;
  tipo: string | null;
  modello: string | null;
  stato: string;
  difetto: string;
  consegna_prevista: string | null;
  storia: { stato: string; ts: string }[];
}

export interface GestionaleClient {
  readonly name: 'demo' | 'http' | 'db';
  /** Solo i gestionali che collegano le schede con il codice stampato sulla ricevuta. */
  findSchede?(q: { codes?: string[]; ids?: string[] }): Promise<SchedaGestionale[]>;
  getSlots(q: { locationId: string; serviceMode: ServiceMode; from: string; days: number }): Promise<SlotDTO[]>;
  createBooking(req: BookingRequest): Promise<BookingResult>;
  rescheduleBooking(ref: string, slotId: string): Promise<BookingResult>;
  cancelBooking(ref: string, reason: string): Promise<void>;
  sendQuoteDecision(d: { repairRef: string; quoteVersion: number; decision: 'approve' | 'reject'; reason?: string }): Promise<void>;
  sendPayment(p: { paymentId: string; repairRef: string | null; purpose: string; amountCents: number }): Promise<void>;
  sendTicketMessage(m: { ticketId: string; subject: string; customerId: string; customerName: string; body: string }): Promise<void>;
  sendFallbackMessage(m: { userId: string; phone: string | null; channel: 'sms' | 'whatsapp'; text: string }): Promise<void>;
}
