import { SCHEMA, type ColType, type Rows, type TableName } from './schema';
import {
  parseWhere,
  RowNotFound,
  UniqueViolation,
  VersionConflict,
  type FindOptions,
  type Store,
  type Table,
  type Where,
} from './types';

/**
 * Adapter Supabase (Postgres via PostgREST) con chiave `service_role`, usata
 * solo dall'API. Le tabelle hanno RLS attivo senza policy pubbliche: l'app non
 * può leggerle direttamente. Schema: `supabase/migrations/0001_init.sql`.
 */

export interface PgResult {
  data: unknown;
  error: { code?: string; message: string; details?: string | null } | null;
  count?: number | null;
}

/** Sottoinsieme del query builder di supabase-js usato dall'adapter. */
export interface PgBuilder extends PromiseLike<PgResult> {
  select(columns?: string, options?: { count?: 'exact'; head?: boolean }): PgBuilder;
  insert(values: object): PgBuilder;
  update(values: object): PgBuilder;
  delete(): PgBuilder;
  eq(column: string, value: unknown): PgBuilder;
  neq(column: string, value: unknown): PgBuilder;
  is(column: string, value: null): PgBuilder;
  not(column: string, operator: string, value: unknown): PgBuilder;
  in(column: string, values: readonly unknown[]): PgBuilder;
  lt(column: string, value: unknown): PgBuilder;
  lte(column: string, value: unknown): PgBuilder;
  gt(column: string, value: unknown): PgBuilder;
  gte(column: string, value: unknown): PgBuilder;
  order(column: string, options: { ascending: boolean }): PgBuilder;
  limit(count: number): PgBuilder;
  maybeSingle(): PgBuilder;
  single(): PgBuilder;
}

export interface SupabaseLike {
  from(table: string): PgBuilder;
}

function normalize(types: Record<string, ColType>, raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, type] of Object.entries(types)) {
    const v = raw[key];
    if (v == null) out[key] = null;
    else if (type === 'timestamp') out[key] = new Date(v as string).toISOString();
    else if (type === 'date') out[key] = String(v).slice(0, 10);
    else if (type === 'int') out[key] = Number(v);
    else out[key] = v;
  }
  return out;
}

function fail(table: string, error: NonNullable<PgResult['error']>): never {
  if (error.code === '23505') {
    const cols = /\(([^)]+)\)=/.exec(error.details ?? '')?.[1]?.split(',').map((s) => s.trim()) ?? [];
    throw new UniqueViolation(table, cols);
  }
  throw new Error(`Supabase ${table}: ${error.message}`);
}

class SupabaseTable<K extends TableName> implements Table<Rows[K]> {
  private readonly types: Record<string, ColType>;

  constructor(
    private readonly client: SupabaseLike,
    private readonly name: K,
  ) {
    this.types = Object.fromEntries(Object.entries(SCHEMA[name].columns).map(([k, col]) => [k, col.type]));
  }

  private row(raw: unknown): Rows[K] {
    return normalize(this.types, raw as Record<string, unknown>) as Rows[K];
  }

  private apply(q: PgBuilder, where?: Where<Rows[K]>): PgBuilder | null {
    for (const cond of parseWhere(where as Record<string, unknown>)) {
      if (cond.op === 'eq') q = cond.value === null ? q.is(cond.field, null) : q.eq(cond.field, cond.value);
      else if (cond.op === 'ne') q = cond.value === null ? q.not(cond.field, 'is', null) : q.neq(cond.field, cond.value);
      else if (cond.op === 'in') {
        if (cond.value.length === 0) return null;
        q = q.in(cond.field, cond.value);
      } else q = q[cond.op](cond.field, cond.value);
    }
    return q;
  }

  async get(id: string) {
    const { data, error } = await this.client.from(this.name).select('*').eq('id', id).maybeSingle();
    if (error) fail(this.name, error);
    return data ? this.row(data) : null;
  }

  async findOne(where: Where<Rows[K]>) {
    return (await this.findMany(where, { limit: 1 }))[0] ?? null;
  }

  async findMany(where?: Where<Rows[K]>, opts: FindOptions<Rows[K]> = {}) {
    let q = this.apply(this.client.from(this.name).select('*'), where);
    if (!q) return [];
    if (opts.orderBy) q = q.order(opts.orderBy, { ascending: !opts.desc });
    if (opts.limit != null) q = q.limit(opts.limit);
    const { data, error } = await q;
    if (error) fail(this.name, error);
    return ((data as unknown[]) ?? []).map((r) => this.row(r));
  }

  async count(where?: Where<Rows[K]>) {
    const q = this.apply(this.client.from(this.name).select('id', { count: 'exact', head: true }), where);
    if (!q) return 0;
    const { count, error } = await q;
    if (error) fail(this.name, error);
    return count ?? 0;
  }

  async insert(row: Rows[K]) {
    const { data, error } = await this.client.from(this.name).insert(row).select('*').single();
    if (error) fail(this.name, error);
    return this.row(data);
  }

  async update(id: string, patch: Partial<Rows[K]>, opts: { expectVersion?: number } = {}) {
    const { id: _ignored, ...values } = patch as Record<string, unknown>;
    let q = this.client.from(this.name).update(values).eq('id', id);
    if (opts.expectVersion != null) q = q.eq('version', opts.expectVersion);
    const { data, error } = await q.select('*');
    if (error) fail(this.name, error);
    const rows = (data as unknown[]) ?? [];
    if (rows.length === 0) {
      if (opts.expectVersion != null && (await this.get(id))) throw new VersionConflict(this.name, id);
      throw new RowNotFound(this.name, id);
    }
    return this.row(rows[0]);
  }

  async delete(id: string) {
    const { error } = await this.client.from(this.name).delete().eq('id', id);
    if (error) fail(this.name, error);
  }

  async deleteWhere(where: Where<Rows[K]>) {
    const q = this.apply(this.client.from(this.name).delete(), where);
    if (!q) return 0;
    const { data, error } = await q.select('id');
    if (error) fail(this.name, error);
    return ((data as unknown[]) ?? []).length;
  }
}

export class SupabaseStore implements Store {
  readonly driver = 'supabase' as const;
  constructor(private readonly client: SupabaseLike) {}
  table<K extends TableName>(name: K): Table<Rows[K]> {
    return new SupabaseTable(this.client, name);
  }
}
