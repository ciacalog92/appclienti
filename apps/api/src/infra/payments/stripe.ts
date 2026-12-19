import { NotEnabled } from '../../lib/errors';
import type { CreatePaymentInput, PaymentProvider } from './types';

/**
 * Stripe — NON ATTIVO. Verrà collegato solo dopo l'approvazione esplicita del
 * titolare (requisito di progetto: nessun pagamento reale prima del via libera).
 *
 * Piano di collegamento:
 * 1. `npm i stripe -w @bottega/api`, chiavi in STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET.
 * 2. createPayment → `stripe.paymentIntents.create({ amount, currency: 'eur',
 *    automatic_payment_methods: { enabled: true }, metadata }, { idempotencyKey })`
 *    e restituire `client_secret` all'app (PaymentSheet con Apple Pay e Google Pay).
 * 3. Abbonamenti → Stripe Billing: `customers.create`, `subscriptions.create` con
 *    `payment_behavior: 'default_incomplete'`, prezzi creati dai piani del backend.
 * 4. Webhook `/v1/webhooks/stripe`: verifica firma con `stripe.webhooks.constructEvent`,
 *    poi `payment_intent.succeeded|payment_failed`, `invoice.paid|payment_failed`,
 *    `customer.subscription.updated|deleted` → `handlePaymentResult` (già idempotente).
 * 5. Apple Pay: registrare il dominio e il merchant id; Google Pay: abilitarlo in dashboard.
 */
export class StripePaymentProvider implements PaymentProvider {
  readonly name = 'stripe' as const;

  async createPayment(_input: CreatePaymentInput): Promise<{ providerRef: string; clientSecret: string | null }> {
    throw NotEnabled('Pagamenti reali non ancora attivati: serve l’approvazione del titolare.');
  }

  async refund(): Promise<void> {
    throw NotEnabled('Pagamenti reali non ancora attivati.');
  }
}
