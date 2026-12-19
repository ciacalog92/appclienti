import type { Ctx } from '../domain/context';
import { uuid } from '../lib/crypto';
import { UniqueViolation } from '../infra/store/types';
import { LEGAL_NOTE, PLANS } from './demo';

/**
 * Produzione: carica i piani mancanti (prezzi dal brief, annuale = 10
 * mensilità). Non tocca i piani già presenti, così le modifiche fatte nel
 * database restano. Niente clienti, listino o sedi di prova.
 */
export async function seedCatalog(ctx: Ctx): Promise<number> {
  const t = ctx.store.table('plans');
  let added = 0;
  for (const [i, p] of PLANS.entries()) {
    if (await t.findOne({ code: p.code })) continue;
    try {
      await t.insert({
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
      added++;
    } catch (err) {
      if (!(err instanceof UniqueViolation)) throw err;
    }
  }
  return added;
}
