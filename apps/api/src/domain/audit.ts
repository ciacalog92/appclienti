import { uuid } from '../lib/crypto';
import type { Ctx } from './context';

export interface AuditEntry {
  actorKind: 'user' | 'gestionale' | 'system';
  actorId?: string | null;
  action: string;
  entity?: string;
  entityId?: string;
  meta?: Record<string, unknown>;
}

/** Registro accessi e operazioni sensibili (retention 12 mesi). Mai dati personali in `meta`. */
export async function audit(ctx: Ctx, e: AuditEntry): Promise<void> {
  await ctx.store.table('audit_log').insert({
    id: uuid(),
    actor_kind: e.actorKind,
    actor_id: e.actorId ?? null,
    action: e.action,
    entity: e.entity ?? null,
    entity_id: e.entityId ?? null,
    meta: e.meta ?? {},
    at: ctx.clock.now().toISOString(),
  });
}
