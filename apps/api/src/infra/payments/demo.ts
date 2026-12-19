import { randomUUID } from 'node:crypto';
import type { CreatePaymentInput, PaymentProvider } from './types';

/** Provider DEMO: nessun addebito, nessun dato carta. L'esito si simula dall'app. */
export class DemoPaymentProvider implements PaymentProvider {
  readonly name = 'demo' as const;
  readonly created: CreatePaymentInput[] = [];
  readonly refunds: { providerRef: string; amountCents: number }[] = [];

  async createPayment(input: CreatePaymentInput) {
    this.created.push(input);
    return { providerRef: `demo_pi_${randomUUID()}`, clientSecret: null };
  }

  async refund(providerRef: string, amountCents: number) {
    this.refunds.push({ providerRef, amountCents });
  }
}
