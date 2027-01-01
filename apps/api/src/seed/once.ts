import type { Ctx } from '../domain/context';
import type { Store } from '../infra/store/types';
import { UniqueViolation } from '../infra/store/types';
import { uuid, withDeterministicIds } from '../lib/crypto';
import { seedDemo } from './demo';

/** Cambiarla ricarica i dati demo in un database che ha già la versione precedente. */
export const DEMO_SEED_VERSION = 'v1';
const MARKER = { scope: 'demo-seed', key: DEMO_SEED_VERSION } as const;

/** Un inserimento già fatto da un'altra istanza (stesso id) non è un errore. */
function tolerant(store: Store): Store {
  return {
    driver: store.driver,
    table(name) {
      const t = store.table(name);
      return {
        ...t,
        get: t.get.bind(t),
        findOne: t.findOne.bind(t),
        findMany: t.findMany.bind(t),
        count: t.count.bind(t),
        update: t.update.bind(t),
        delete: t.delete.bind(t),
        deleteWhere: t.deleteWhere.bind(t),
        async insert(row) {
          try {
            return await t.insert(row);
          } catch (e) {
            if (!(e instanceof UniqueViolation)) throw e;
            return (await t.get(row.id)) ?? row;
          }
        },
      } as typeof t;
    },
  };
}

/**
 * Carica i dati demo in un database condiviso (Supabase) una sola volta.
 * Più istanze che partono insieme scrivono le stesse righe con gli stessi id:
 * i doppioni vengono ignorati e il segnaposto finale dice che il caricamento è completo.
 */
export async function seedDemoOnce(ctx: Ctx): Promise<boolean> {
  const markers = ctx.store.table('idempotency_keys');
  if (await markers.findOne(MARKER)) return false;
  await withDeterministicIds(`bottega-demo-${DEMO_SEED_VERSION}`, () => seedDemo({ ...ctx, store: tolerant(ctx.store) }, { ignoreExisting: true }));
  try {
    await markers.insert({ id: uuid(), ...MARKER, response: { status: 200, body: { seededAt: ctx.clock.now().toISOString() } }, created_at: ctx.clock.now().toISOString() });
  } catch (e) {
    if (!(e instanceof UniqueViolation)) throw e;
  }
  return true;
}
