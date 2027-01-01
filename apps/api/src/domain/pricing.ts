import { PART_TIER_DESCRIPTIONS, PART_TIER_LABELS, PART_TIERS, type PriceEstimateDTO, type ProblemCategory } from '@bottega/shared';
import type { DeviceRow, PriceListItemRow } from '../infra/store/schema';
import type { Ctx } from './context';

/**
 * Stima di prezzo dal listino ufficiale (sincronizzato dal gestionale).
 * Nessun prezzo è calcolato o inventato: se il listino non copre il caso,
 * la risposta lo dice e rimanda al preventivo dopo la diagnosi.
 */

function modelMatches(item: PriceListItemRow, model: string): number {
  if (item.model_match === '*') return 1;
  return model.toLowerCase().includes(item.model_match.toLowerCase()) ? 2 + item.model_match.length : 0;
}

export async function estimate(ctx: Ctx, device: DeviceRow, problem: ProblemCategory): Promise<PriceEstimateDTO> {
  const items = await ctx.store.table('price_list_items').findMany({
    device_category: device.category,
    problem_category: problem,
    active: true,
  });
  // Tiene solo le voci più specifiche per il modello (es. "iPhone 13 Pro" batte "iPhone 13" e "*").
  const scored = items.map((i) => ({ i, s: modelMatches(i, device.model) })).filter((x) => x.s > 0);
  const best = Math.max(0, ...scored.map((x) => x.s));
  const chosen = scored.filter((x) => x.s === best).map((x) => x.i);
  if (chosen.length === 0) {
    return {
      available: false,
      minCents: null,
      maxCents: null,
      options: [],
      listVersion: null,
      note: 'Per questo problema serve una verifica in negozio: il tecnico ti farà un preventivo dopo la diagnosi.',
    };
  }
  const tierOrder = (t: string | null) => (t ? PART_TIERS.indexOf(t as (typeof PART_TIERS)[number]) : -1);
  chosen.sort((a, b) => tierOrder(a.part_tier) - tierOrder(b.part_tier) || a.price_cents - b.price_cents);
  const prices = chosen.map((c) => c.price_cents);
  return {
    available: true,
    minCents: Math.min(...prices),
    maxCents: Math.max(...prices),
    listVersion: chosen[0]!.list_version,
    note: 'Prezzo indicativo dal listino, IVA inclusa. Il prezzo finale è quello del preventivo che approvi dopo la diagnosi.',
    options: chosen.map((c) => ({
      tier: c.part_tier,
      tierLabel: c.part_tier ? PART_TIER_LABELS[c.part_tier] : null,
      tierDescription: c.part_tier ? PART_TIER_DESCRIPTIONS[c.part_tier] : null,
      repairType: c.repair_type,
      priceCents: c.price_cents,
      durationMinutes: c.duration_minutes,
      warrantyMonths: c.warranty_months,
      isDowngrade: c.is_downgrade,
    })),
  };
}
