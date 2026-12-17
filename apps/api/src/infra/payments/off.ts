import { NotEnabled } from '../../lib/errors';
import type { PaymentProvider } from './types';

/** Pagamenti in app spenti: piani e importi restano visibili, si paga in negozio. */
export class OffPaymentProvider implements PaymentProvider {
  readonly name = 'off' as const;
  async createPayment(): Promise<never> {
    throw NotEnabled('I pagamenti in app non sono ancora attivi: puoi attivare il piano o saldare in negozio.');
  }
  async refund(): Promise<never> {
    throw NotEnabled('I pagamenti in app non sono attivi');
  }
}
