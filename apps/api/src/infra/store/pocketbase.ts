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
 * Adapter PocketBase (≥ 0.23) autenticato come superuser, usato solo dall'API.
 * Le collection hanno prefisso `bt_` (PocketBase ha già una collection `users`)
 * e regole API nulle: nessun accesso diretto dall'app.
 *
 * Differenze gestite qui:
 * - PocketBase non ha NULL per testo e date: si salva '' e si rilegge null;
 *   gli interi annullabili sono campi `json` (vedi generatore schema).
 * - Le date arrivano come "2026-12-16 10:00:00.000Z" e vengono normalizzate.
 * - Il controllo di versione è read-check-write (non atomico). Con una sola
 *   istanza API va bene; con più istanze serve un hook PocketBase lato server.
 */

export const PB_PREFIX = 'bt_';

export interface PbCollection {
  getOne(id: string): Promise<Record<string, unknown>>;
  getList(
    page: number,
    perPage: number,
    options?: { filter?: string; sort?: string; skipTotal?: boolean },
  ): Promise<{ items: Record<string, unknown>[]; totalItems: number }>;
  getFullList(options?: { filter?: string; sort?: string; batch?: number }): Promise<Record<string, unknown>[]>;
  create(data: Record<string, unknown>): Promise<Record<string, unknown>>;
  update(id: string, data: Record<string, unknown>): Promise<Record<string, unknown>>;
  delete(id: string): Promise<boolean>;
}

export interface PocketBaseLike {
  collection(name: string): PbCollection;
  filter(expr: string, params?: Record<string, unknown>): string;
}

const nullAsEmpty = (type: ColType) => type === 'text' || type === 'uuid' || type === 'timestamp' || type === 'date';

/** Tipo di campo PocketBase per una colonna (gli int annullabili diventano json). */
export function pbFieldType(type: ColType, nullable: boolean): 'text' | 'number' | 'bool' | 'date' | 'json' {
  if (type === 'int') return nullable ? 'json' : 'number';
  if (type === 'bool') return 'bool';
  if (type === 'timestamp' || type === 'date') return 'date';
  if (type === 'json') return 'json';
  return 'text';
}

function pbDate(v: string, type: ColType): string {
  const d = type === 'date' ? new Date(`${v}T00:00:00.000Z`) : new Date(v);
  return d.toISOString().replace('T', ' ');
}

export function toPb(name: TableName, row: Record<string, unknown>): Record<string, unknown> {
  const cols = SCHEMA[name].columns as Record<string, { type: ColType; nullable: boolean }>;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(row)) {
    const col = cols[key];
    if (!col) continue;
    if (v == null) out[key] = nullAsEmpty(col.type) ? '' : null;
    else if (col.type === 'timestamp' || col.type === 'date') out[key] = pbDate(v as string, col.type);
    else out[key] = v;
  }
  return out;
}

export function fromPb(name: TableName, rec: Record<string, unknown>): Record<string, unknown> {
  const cols = SCHEMA[name].columns as Record<string, { type: ColType; nullable: boolean }>;
  const out: Record<string, unknown> = {};
  for (const [key, col] of Object.entries(cols)) {
    const v = rec[key];
    if (v == null || (v === '' && col.nullable)) out[key] = null;
    else if (col.type === 'timestamp') out[key] = new Date(String(v).replace(' ', 'T')).toISOString();
    else if (col.type === 'date') out[key] = new Date(String(v).replace(' ', 'T')).toISOString().slice(0, 10);
    else if (col.type === 'int') out[key] = Number(v);
    else out[key] = v;
  }
  return out;
}

/** Costruisce il filtro PocketBase; `null` se la condizione è impossibile (IN vuoto). */
export function buildFilter(pb: Pick<PocketBaseLike, 'filter'>, name: TableName, where?: Record<string, unknown>): string | null {
  const cols = SCHEMA[name].columns as Record<string, { type: ColType; nullable: boolean }>;
  const parts: string[] = [];
  let i = 0;
  const param = (field: string, op: string, value: unknown, type: ColType) => {
    const key = `p${i++}`;
    const v = type === 'timestamp' || type === 'date' ? pbDate(value as string, type) : value;
    return pb.filter(`${field} ${op} {:${key}}`, { [key]: v });
  };
  for (const cond of parseWhere(where)) {
    const col = cols[cond.field];
    if (!col) throw new Error(`Colonna sconosciuta ${name}.${cond.field}`);
    const empty = nullAsEmpty(col.type) ? "''" : 'null';
    if (cond.op === 'eq') parts.push(cond.value === null ? `${cond.field} = ${empty}` : param(cond.field, '=', cond.value, col.type));
    else if (cond.op === 'ne') {
      // Come in SQL: `<> x` esclude i valori vuoti.
      if (cond.value === null) parts.push(`${cond.field} != ${empty}`);
      else parts.push(col.nullable ? `(${param(cond.field, '!=', cond.value, col.type)} && ${cond.field} != ${empty})` : param(cond.field, '!=', cond.value, col.type));
    }
    else if (cond.op === 'in') {
      if (cond.value.length === 0) return null;
      parts.push(`(${cond.value.map((v) => param(cond.field, '=', v, col.type)).join(' || ')})`);
    } else {
      const op = { lt: '<', lte: '<=', gt: '>', gte: '>=' }[cond.op];
      parts.push(param(cond.field, op, cond.value, col.type));
    }
  }
  return parts.join(' && ');
}

function isNotFound(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 404;
}

function mapError(name: string, err: unknown): never {
  const data = (err as { response?: { data?: Record<string, { code?: string }> } })?.response?.data;
  if (data) {
    const dup = Object.entries(data).filter(([, v]) => v?.code === 'validation_not_unique').map(([k]) => k);
    if (dup.length) throw new UniqueViolation(name, dup);
  }
  throw err;
}

class PocketBaseTable<K extends TableName> implements Table<Rows[K]> {
  constructor(
    private readonly pb: PocketBaseLike,
    private readonly name: K,
  ) {}

  private get col() {
    return this.pb.collection(PB_PREFIX + this.name);
  }

  private row(rec: Record<string, unknown>): Rows[K] {
    return fromPb(this.name, rec) as Rows[K];
  }

  async get(id: string) {
    try {
      return this.row(await this.col.getOne(id));
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
  }

  async findOne(where: Where<Rows[K]>) {
    return (await this.findMany(where, { limit: 1 }))[0] ?? null;
  }

  async findMany(where?: Where<Rows[K]>, opts: FindOptions<Rows[K]> = {}) {
    const filter = buildFilter(this.pb, this.name, where as Record<string, unknown>);
    if (filter === null) return [];
    const sort = opts.orderBy ? `${opts.desc ? '-' : ''}${opts.orderBy}` : undefined;
    const options = { ...(filter ? { filter } : {}), ...(sort ? { sort } : {}) };
    const items =
      opts.limit != null
        ? (await this.col.getList(1, opts.limit, { ...options, skipTotal: true })).items
        : await this.col.getFullList({ ...options, batch: 500 });
    return items.map((r) => this.row(r));
  }

  async count(where?: Where<Rows[K]>) {
    const filter = buildFilter(this.pb, this.name, where as Record<string, unknown>);
    if (filter === null) return 0;
    return (await this.col.getList(1, 1, filter ? { filter } : {})).totalItems;
  }

  async insert(row: Rows[K]) {
    try {
      return this.row(await this.col.create(toPb(this.name, row as Record<string, unknown>)));
    } catch (err) {
      mapError(this.name, err);
    }
  }

  async update(id: string, patch: Partial<Rows[K]>, opts: { expectVersion?: number } = {}) {
    if (opts.expectVersion != null) {
      const current = await this.get(id);
      if (!current) throw new RowNotFound(this.name, id);
      if ((current as Record<string, unknown>).version !== opts.expectVersion) throw new VersionConflict(this.name, id);
    }
    const { id: _ignored, ...values } = patch as Record<string, unknown>;
    try {
      return this.row(await this.col.update(id, toPb(this.name, values)));
    } catch (err) {
      if (isNotFound(err)) throw new RowNotFound(this.name, id);
      mapError(this.name, err);
    }
  }

  async delete(id: string) {
    try {
      await this.col.delete(id);
    } catch (err) {
      if (!isNotFound(err)) throw err;
    }
  }

  async deleteWhere(where: Where<Rows[K]>) {
    const victims = await this.findMany(where);
    for (const v of victims) await this.delete(v.id);
    return victims.length;
  }
}

export class PocketBaseStore implements Store {
  readonly driver = 'pocketbase' as const;
  constructor(private readonly pb: PocketBaseLike) {}
  table<K extends TableName>(name: K): Table<Rows[K]> {
    return new PocketBaseTable(this.pb, name);
  }
}
