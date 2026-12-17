import type { Rows, TableName } from './schema';

/**
 * Porta di persistenza. Volutamente piccola: ogni operazione si traduce in modo
 * diretto su PostgREST (Supabase), sull'SDK PocketBase e sulla memoria.
 */

export type Op<V> = V | { in: readonly V[] } | { ne: V } | { lt: V } | { lte: V } | { gt: V } | { gte: V };
export type Where<R> = { [K in keyof R]?: Op<R[K]> };

export interface FindOptions<R> {
  orderBy?: keyof R & string;
  desc?: boolean;
  limit?: number;
}

export interface Table<R extends { id: string }> {
  get(id: string): Promise<R | null>;
  findOne(where: Where<R>): Promise<R | null>;
  findMany(where?: Where<R>, opts?: FindOptions<R>): Promise<R[]>;
  count(where?: Where<R>): Promise<number>;
  /** Lancia `UniqueViolation` se viola un vincolo di unicità. */
  insert(row: R): Promise<R>;
  /** Con `expectVersion` aggiorna solo se la colonna `version` coincide (concorrenza ottimistica). */
  update(id: string, patch: Partial<R>, opts?: { expectVersion?: number }): Promise<R>;
  delete(id: string): Promise<void>;
  deleteWhere(where: Where<R>): Promise<number>;
}

export interface Store {
  readonly driver: 'memory' | 'supabase' | 'pocketbase';
  table<K extends TableName>(name: K): Table<Rows[K]>;
}

export class UniqueViolation extends Error {
  constructor(readonly table: string, readonly columns: string[]) {
    super(`Valore duplicato in ${table}(${columns.join(', ')})`);
  }
}
export class VersionConflict extends Error {
  constructor(readonly table: string, readonly id: string) {
    super(`Versione cambiata per ${table}/${id}`);
  }
}
export class RowNotFound extends Error {
  constructor(readonly table: string, readonly id: string) {
    super(`Riga non trovata ${table}/${id}`);
  }
}

const OPS = new Set(['in', 'ne', 'lt', 'lte', 'gt', 'gte']);

export type ParsedCond =
  | { field: string; op: 'eq'; value: unknown }
  | { field: string; op: 'in'; value: readonly unknown[] }
  | { field: string; op: 'ne' | 'lt' | 'lte' | 'gt' | 'gte'; value: unknown };

/** Trasforma un `Where` in condizioni esplicite, condivise dagli adapter. */
export function parseWhere(where: Record<string, unknown> | undefined): ParsedCond[] {
  if (!where) return [];
  const out: ParsedCond[] = [];
  for (const [field, raw] of Object.entries(where)) {
    if (raw === undefined) continue;
    if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
      const keys = Object.keys(raw);
      if (keys.length === 1 && OPS.has(keys[0]!)) {
        const op = keys[0] as 'in' | 'ne' | 'lt' | 'lte' | 'gt' | 'gte';
        const value = (raw as Record<string, unknown>)[op];
        if (op === 'in') out.push({ field, op, value: value as readonly unknown[] });
        else out.push({ field, op, value });
        continue;
      }
    }
    out.push({ field, op: 'eq', value: raw });
  }
  return out;
}
