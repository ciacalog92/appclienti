import { SCHEMA, type ColType, type Rows, type TableName } from './schema';
import {
  parseWhere,
  RowNotFound,
  UniqueViolation,
  VersionConflict,
  type FindOptions,
  type ParsedCond,
  type Store,
  type Table,
  type Where,
} from './types';

/** Adapter in memoria: usato in modalità demo e nei test. */

const clone = <T>(v: T): T => structuredClone(v);

function comparable(type: ColType | undefined, v: unknown): unknown {
  if (v == null) return v;
  if (type === 'timestamp' || type === 'date') return new Date(v as string).getTime();
  return v;
}

export function matches(row: Record<string, unknown>, conds: ParsedCond[], types: Record<string, ColType>): boolean {
  return conds.every((cond) => {
    const t = types[cond.field];
    const a = comparable(t, row[cond.field]);
    switch (cond.op) {
      case 'eq':
        return cond.value === null ? a == null : a === comparable(t, cond.value);
      case 'in':
        return cond.value.some((v) => comparable(t, v) === a);
      case 'ne':
        // Come in SQL: `col <> x` non include le righe con col NULL.
        return cond.value === null ? a != null : a != null && a !== comparable(t, cond.value);
      default: {
        if (a == null) return false;
        const b = comparable(t, cond.value) as number | string;
        const x = a as number | string;
        if (cond.op === 'lt') return x < b;
        if (cond.op === 'lte') return x <= b;
        if (cond.op === 'gt') return x > b;
        return x >= b;
      }
    }
  });
}

class MemoryTable<K extends TableName> implements Table<Rows[K]> {
  private readonly rows = new Map<string, Rows[K]>();
  private readonly types: Record<string, ColType>;
  private readonly allowed: Record<string, readonly string[] | undefined>;

  constructor(private readonly name: K) {
    const cols = SCHEMA[name].columns as Record<string, { type: ColType; values?: readonly string[] }>;
    this.types = Object.fromEntries(Object.entries(cols).map(([k, col]) => [k, col.type]));
    this.allowed = Object.fromEntries(Object.entries(cols).map(([k, col]) => [k, col.values]));
  }

  /** Come un database vero: una colonna sconosciuta è un errore, non un filtro vuoto. */
  private checkColumns(keys: Iterable<string>, op: string) {
    for (const k of keys) if (!(k in this.types)) throw new Error(`${this.name}.${op}: colonna sconosciuta «${k}»`);
  }

  /** Come i CHECK di Postgres: un valore fuori elenco è un errore. */
  private checkValues(row: Record<string, unknown>) {
    for (const [k, v] of Object.entries(row)) {
      const allowed = this.allowed[k];
      if (allowed && v != null && !allowed.includes(v as string)) throw new Error(`${this.name}.${k}: valore non ammesso «${String(v)}»`);
    }
  }

  private checkUnique(row: Record<string, unknown>, ignoreId?: string) {
    for (const cols of SCHEMA[this.name].unique) {
      if (cols.some((col) => row[col] == null)) continue;
      for (const other of this.rows.values()) {
        const o = other as Record<string, unknown>;
        if (o.id === ignoreId) continue;
        if (cols.every((col) => o[col] === row[col])) throw new UniqueViolation(this.name, cols);
      }
    }
  }

  async get(id: string) {
    const r = this.rows.get(id);
    return r ? clone(r) : null;
  }

  async findOne(where: Where<Rows[K]>) {
    return (await this.findMany(where, { limit: 1 }))[0] ?? null;
  }

  async findMany(where?: Where<Rows[K]>, opts: FindOptions<Rows[K]> = {}) {
    const conds = parseWhere(where as Record<string, unknown>);
    this.checkColumns(conds.map((c) => c.field), 'where');
    if (opts.orderBy) this.checkColumns([opts.orderBy as string], 'orderBy');
    let list = [...this.rows.values()].filter((r) => matches(r as Record<string, unknown>, conds, this.types));
    if (opts.orderBy) {
      const key = opts.orderBy;
      const t = this.types[key];
      list.sort((a, b) => {
        const x = comparable(t, (a as Record<string, unknown>)[key]) as number | string;
        const y = comparable(t, (b as Record<string, unknown>)[key]) as number | string;
        if (x == null) return 1;
        if (y == null) return -1;
        return (x < y ? -1 : x > y ? 1 : 0) * (opts.desc ? -1 : 1);
      });
    }
    if (opts.limit != null) list = list.slice(0, opts.limit);
    return list.map(clone);
  }

  async count(where?: Where<Rows[K]>) {
    return (await this.findMany(where)).length;
  }

  async insert(row: Rows[K]) {
    this.checkColumns(Object.keys(row), 'insert');
    const missing = Object.keys(this.types).filter((k) => !(k in (row as object)));
    if (missing.length) throw new Error(`${this.name}.insert: mancano le colonne ${missing.join(', ')}`);
    this.checkValues(row as Record<string, unknown>);
    if (this.rows.has(row.id)) throw new UniqueViolation(this.name, ['id']);
    this.checkUnique(row as Record<string, unknown>);
    this.rows.set(row.id, clone(row));
    return clone(row);
  }

  async update(id: string, patch: Partial<Rows[K]>, opts: { expectVersion?: number } = {}) {
    this.checkColumns(Object.keys(patch), 'update');
    this.checkValues(patch as Record<string, unknown>);
    const current = this.rows.get(id);
    if (!current) throw new RowNotFound(this.name, id);
    if (opts.expectVersion != null && (current as Record<string, unknown>).version !== opts.expectVersion) {
      throw new VersionConflict(this.name, id);
    }
    const next = { ...current, ...clone(patch), id } as Rows[K];
    this.checkUnique(next as Record<string, unknown>, id);
    this.rows.set(id, next);
    return clone(next);
  }

  async delete(id: string) {
    this.rows.delete(id);
  }

  async deleteWhere(where: Where<Rows[K]>) {
    const victims = await this.findMany(where);
    for (const v of victims) this.rows.delete(v.id);
    return victims.length;
  }
}

export class MemoryStore implements Store {
  readonly driver = 'memory' as const;
  private readonly tables = new Map<TableName, MemoryTable<TableName>>();

  table<K extends TableName>(name: K): Table<Rows[K]> {
    let t = this.tables.get(name);
    if (!t) {
      t = new MemoryTable(name) as unknown as MemoryTable<TableName>;
      this.tables.set(name, t);
    }
    return t as unknown as Table<Rows[K]>;
  }
}
