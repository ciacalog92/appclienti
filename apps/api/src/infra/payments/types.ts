export interface CreatePaymentInput {
  amountCents: number;
  currency: 'EUR';
  description: string;
  idempotencyKey: string;
  customerRef: string;
  metadata: Record<string, string>;
}

/**
 * Pagamenti. Nessun dato carta passa dall'app o dall'API: con Stripe l'app usa
 * PaymentSheet (carta, Apple Pay, Google Pay) con il `clientSecret`.
 */
export interface PaymentProvider {
  readonly name: 'demo' | 'stripe' | 'off';
  createPayment(input: CreatePaymentInput): Promise<{ providerRef: string; clientSecret: string | null }>;
  refund(providerRef: string, amountCents: number): Promise<void>;
}
