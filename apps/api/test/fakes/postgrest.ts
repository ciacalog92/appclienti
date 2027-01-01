import { FOREIGN_KEYS } from '../../src/infra/store/relations';
import { SCHEMA, type ColType, type TableName } from '../../src/infra/store/schema';
import type { PgBuilder, PgResult, SupabaseLike } from '../../src/infra/store/supabase';

/**
 * Simulatore di PostgREST/Postgres abbastanza fedele per l'adapter Supabase:
 * - timestamp restituiti come `2026-12-14T09:00:00+00:00`, date `YYYY-MM-DD`;
 * - NULL distinti nei vincoli unici, `<>` che esclude i NULL;
 * - errori 23505 (unique), 23502 (not null), 23503 (chiave esterna), 42703 (colonna inesistente);
 * - chiavi esterne di `relations.ts` con on delete cascade / set null / restrict.
 */

type Row = Record<string, unknown>;
type Filter = { col: string; op: 'eq' | 'neq' | 'is' | 'notnull' | 'in' | 'lt' | 'lte' | 'gt' | 'gte'; value: unknown };

const cols = (t: string) => SCHEMA[t as TableName].columns as Record<string, { type: ColType; nullable: boolean }>;

function toPg(type: ColType, v: unknown): unknown {
  if (v == null) return null;
  if (type === 'timestamp') return new Date(v as string).toISOString().replace('Z', '+00:00');
  if (type === 'date') return String(v).slice(0, 10);
  return structuredClone(v);
}

function cmp(type: ColType, v: unknown): number | string | boolean {
  if (type === 'timestamp' || type === 'date') return new Date(String(v)).getTime();
  if (type === 'int') return Number(v);
  return v as string | boolean;
}

export class FakePostgrest implements SupabaseLike {
  readonly tables = new Map<string, Map<string, Row>>();
  queries = 0;

  rows(table: string) {
    if (!SCHEMA[table as TableName]) throw new Error(`relation "${table}" does not exist`);
    let m = this.tables.get(table);
    if (!m) this.tables.set(table, (m = new Map()));
    return m;
  }

  from(table: string): PgBuilder {
    return new Builder(this, table);
  }
}

class Builder implements PgBuilder {
  private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private filters: Filter[] = [];
  private values: Row | null = null;
  private returning = false;
  private countMode = false;
  private head = false;
  private orderBy: { col: string; asc: boolean } | null = null;
  private max: number | null = null;
  private mode: 'many' | 'single' | 'maybe' = 'many';

  constructor(
    private readonly db: FakePostgrest,
    private readonly table: string,
  ) {}

  select(_columns?: string, options?: { count?: 'exact'; head?: boolean }) {
    if (this.op !== 'select') this.returning = true;
    if (options?.count) this.countMode = true;
    if (options?.head) this.head = true;
    return this;
  }
  insert(values: object) {
    this.op = 'insert';
    this.values = values as Row;
    return this;
  }
  update(values: object) {
    this.op = 'update';
    this.values = values as Row;
    return this;
  }
  delete() {
    this.op = 'delete';
    return this;
  }
  private f(col: string, op: Filter['op'], value: unknown) {
    this.filters.push({ col, op, value });
    return this;
  }
  eq(c: string, v: unknown) {
    if (v === null) throw new Error('PostgREST: usare is(col, null) invece di eq(col, null)');
    return this.f(c, 'eq', v);
  }
  neq(c: string, v: unknown) {
    return this.f(c, 'neq', v);
  }
  is(c: string, _v: null) {
    return this.f(c, 'is', null);
  }
  not(c: string, operator: string, v: unknown) {
    if (operator !== 'is' || v !== null) throw new Error('not() supportato solo come not(col, "is", null)');
    return this.f(c, 'notnull', null);
  }
  in(c: string, v: readonly unknown[]) {
    return this.f(c, 'in', v);
  }
  lt(c: string, v: unknown) {
    return this.f(c, 'lt', v);
  }
  lte(c: string, v: unknown) {
    return this.f(c, 'lte', v);
  }
  gt(c: string, v: unknown) {
    return this.f(c, 'gt', v);
  }
  gte(c: string, v: unknown) {
    return this.f(c, 'gte', v);
  }
  order(col: string, o: { ascending: boolean }) {
    this.orderBy = { col, asc: o.ascending };
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  maybeSingle() {
    this.mode = 'maybe';
    return this;
  }
  single() {
    this.mode = 'single';
    return this;
  }

  then<A = PgResult, B = never>(onfulfilled?: ((value: PgResult) => A | PromiseLike<A>) | null, onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve()
      .then(() => this.run())
      .then(onfulfilled, onrejected);
  }

  private err(code: string, message: string, details?: string): PgResult {
    return { data: null, error: { code, message, details: details ?? null } };
  }

  private match(row: Row): boolean {
    const defs = cols(this.table);
    return this.filters.every(({ col, op, value }) => {
      const t = defs[col]!.type;
      const a = row[col];
      if (op === 'is') return a == null;
      if (op === 'notnull') return a != null;
      if (a == null) return false; // NULL non soddisfa né =, né <>, né confronti
      if (op === 'in') return (value as unknown[]).some((v) => cmp(t, v) === cmp(t, a));
      const x = cmp(t, a);
      const y = cmp(t, value);
      switch (op) {
        case 'eq':
          return x === y;
        case 'neq':
          return x !== y;
        case 'lt':
          return x < y;
        case 'lte':
          return x <= y;
        case 'gt':
          return x > y;
        default:
          return x >= y;
      }
    });
  }

  private checkColumns(keys: string[]): PgResult | null {
    const defs = cols(this.table);
    for (const k of keys) if (!defs[k]) return this.err('42703', `column ${this.table}.${k} does not exist`);
    return null;
  }

  private unique(row: Row, ignoreId?: string): PgResult | null {
    const rows = this.db.rows(this.table);
    for (const set of [['id'], ...SCHEMA[this.table as TableName].unique] as string[][]) {
      if (set.some((c) => row[c] == null)) continue;
      for (const other of rows.values()) {
        if (other.id === ignoreId) continue;
        if (set.every((c) => JSON.stringify(other[c]) === JSON.stringify(row[c]))) {
          return this.err('23505', `duplicate key value violates unique constraint "${this.table}_${set.join('_')}_key"`, `Key (${set.join(', ')})=(${set.map((c) => row[c]).join(', ')}) already exists.`);
        }
      }
    }
    return null;
  }

  private shape(rows: Row[]): PgResult {
    const defs = cols(this.table);
    const out = rows.map((r) => Object.fromEntries(Object.entries(defs).map(([k, d]) => [k, toPg(d.type, r[k])])));
    if (this.mode === 'single') return out.length === 1 ? { data: out[0], error: null } : this.err('PGRST116', 'JSON object requested, multiple (or no) rows returned');
    if (this.mode === 'maybe') return out.length > 1 ? this.err('PGRST116', 'multiple rows') : { data: out[0] ?? null, error: null };
    return { data: out, error: null };
  }

  /** Riferimenti verso righe inesistenti: errore 23503 come in Postgres. */
  private checkRefs(row: Row): PgResult | null {
    for (const f of FOREIGN_KEYS.filter((x) => x.table === this.table)) {
      const v = row[f.column];
      if (v != null && !this.db.rows(f.references).has(v as string)) {
        return this.err('23503', `insert or update on table "${this.table}" violates foreign key constraint "${this.table}_${f.column}_fkey"`);
      }
    }
    return null;
  }

  /** Applica on delete alle tabelle che puntano alle righe cancellate. */
  private onDelete(table: string, ids: string[]): PgResult | null {
    for (const f of FOREIGN_KEYS.filter((x) => x.references === table)) {
      const children = [...this.db.rows(f.table).values()].filter((r) => ids.includes(r[f.column] as string));
      if (!children.length) continue;
      if (f.onDelete === 'restrict') return this.err('23503', `update or delete on table "${table}" violates foreign key constraint "${f.table}_${f.column}_fkey"`);
      if (f.onDelete === 'set null') for (const c of children) c[f.column] = null;
      else {
        const nested = this.onDelete(f.table, children.map((c) => c.id as string));
        if (nested) return nested;
        for (const c of children) this.db.rows(f.table).delete(c.id as string);
      }
    }
    return null;
  }

  private run(): PgResult {
    this.db.queries++;
    const rows = this.db.rows(this.table);
    const bad = this.checkColumns([...this.filters.map((f) => f.col), ...(this.orderBy ? [this.orderBy.col] : []), ...Object.keys(this.values ?? {})]);
    if (bad) return bad;
    const defs = cols(this.table);

    if (this.op === 'insert') {
      const row: Row = {};
      for (const [k, d] of Object.entries(defs)) {
        const v = this.values![k];
        if (v == null && !d.nullable) return this.err('23502', `null value in column "${k}" violates not-null constraint`);
        row[k] = v == null ? null : toPg(d.type, v);
      }
      const dup = this.unique(row) ?? this.checkRefs(row);
      if (dup) return dup;
      rows.set(row.id as string, row);
      return this.returning ? this.shape([row]) : { data: null, error: null };
    }

    let matched = [...rows.values()].filter((r) => this.match(r));
    if (this.op === 'update') {
      const changed: Row[] = [];
      for (const r of matched) {
        const next = { ...r };
        for (const [k, v] of Object.entries(this.values!)) {
          if (v == null && !defs[k]!.nullable) return this.err('23502', `null value in column "${k}" violates not-null constraint`);
          next[k] = v == null ? null : toPg(defs[k]!.type, v);
        }
        const dup = this.unique(next, r.id as string) ?? this.checkRefs(next);
        if (dup) return dup;
        changed.push(next);
      }
      for (const r of changed) rows.set(r.id as string, r);
      return this.returning ? this.shape(changed) : { data: null, error: null };
    }
    if (this.op === 'delete') {
      const blocked = this.onDelete(this.table, matched.map((r) => r.id as string));
      if (blocked) return blocked;
      for (const r of matched) rows.delete(r.id as string);
      return this.returning ? this.shape(matched) : { data: null, error: null };
    }

    if (this.orderBy) {
      const { col, asc } = this.orderBy;
      const t = defs[col]!.type;
      matched.sort((a, b) => {
        // Postgres: NULLS LAST in ordine crescente, NULLS FIRST in decrescente
        if (a[col] == null && b[col] == null) return 0;
        if (a[col] == null) return asc ? 1 : -1;
        if (b[col] == null) return asc ? -1 : 1;
        const x = cmp(t, a[col]);
        const y = cmp(t, b[col]);
        return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1);
      });
    }
    const count = matched.length;
    if (this.max != null) matched = matched.slice(0, this.max);
    if (this.head) return { data: null, error: null, count };
    const res = this.shape(matched);
    return this.countMode ? { ...res, count } : res;
  }
}
