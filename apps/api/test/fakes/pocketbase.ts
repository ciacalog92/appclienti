import PocketBase from 'pocketbase';
import { SCHEMA, type ColType, type TableName } from '../../src/infra/store/schema';
import { PB_PREFIX, type PbCollection, type PocketBaseLike } from '../../src/infra/store/pocketbase';

/**
 * Simulatore di PocketBase per l'adapter: usa il vero `pb.filter()` dell'SDK
 * per l'escaping e valuta il filtro risultante. Riproduce:
 * - testo e date vuoti salvati come '' (nessun NULL), date "YYYY-MM-DD HH:MM:SS.sssZ";
 * - indici unici parziali (ignorano valori vuoti), errore `validation_not_unique`;
 * - 404 su record inesistente, id con il pattern UUID configurato nello schema.
 */

type Rec = Record<string, unknown>;
const ID_PATTERN = /^[0-9a-f-]{36}$/;

function defs(collection: string) {
  const name = collection.slice(PB_PREFIX.length) as TableName;
  const table = SCHEMA[name];
  if (!collection.startsWith(PB_PREFIX) || !table) throw Object.assign(new Error('Missing collection'), { status: 404 });
  return { name, cols: table.columns as Record<string, { type: ColType; nullable: boolean }>, unique: table.unique as readonly (readonly string[])[] };
}

/* ---------------- valutatore di filtri ---------------- */

type Tok = { t: 'id' | 'op' | 'val' | 'and' | 'or' | 'lp' | 'rp'; v: unknown };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (/\s/.test(ch)) {
      i++;
    } else if (src.startsWith('&&', i)) {
      out.push({ t: 'and', v: null });
      i += 2;
    } else if (src.startsWith('||', i)) {
      out.push({ t: 'or', v: null });
      i += 2;
    } else if (ch === '(') {
      out.push({ t: 'lp', v: null });
      i++;
    } else if (ch === ')') {
      out.push({ t: 'rp', v: null });
      i++;
    } else if (/[!<>=]/.test(ch)) {
      const m = /^(!=|<=|>=|=|<|>)/.exec(src.slice(i))!;
      out.push({ t: 'op', v: m[1] });
      i += m[1]!.length;
    } else if (ch === '"') {
      let j = i + 1;
      while (src[j] !== '"') j += src[j] === '\\' ? 2 : 1;
      out.push({ t: 'val', v: JSON.parse(src.slice(i, j + 1)) });
      i = j + 1;
    } else if (ch === "'") {
      const j = src.indexOf("'", i + 1);
      out.push({ t: 'val', v: src.slice(i + 1, j) });
      i = j + 1;
    } else {
      const m = /^[A-Za-z0-9_.-]+/.exec(src.slice(i));
      if (!m) throw new Error(`Filtro non valido vicino a «${src.slice(i, i + 10)}»`);
      const w = m[0];
      if (w === 'true' || w === 'false') out.push({ t: 'val', v: w === 'true' });
      else if (w === 'null') out.push({ t: 'val', v: null });
      else if (/^-?\d+(\.\d+)?$/.test(w)) out.push({ t: 'val', v: Number(w) });
      else out.push({ t: 'id', v: w });
      i += w.length;
    }
  }
  return out;
}

function compile(filter: string, cols: Record<string, { type: ColType }>): (r: Rec) => boolean {
  const toks = tokenize(filter);
  let p = 0;
  const peek = () => toks[p];
  const expect = (t: Tok['t']) => {
    const tok = toks[p++];
    if (!tok || tok.t !== t) throw new Error(`Filtro non valido: atteso ${t} in «${filter}»`);
    return tok;
  };
  const isEmpty = (v: unknown) => v == null || v === '' || v === 0 || v === false;
  const cmp = (field: string, op: string, value: unknown) => (r: Rec) => {
    if (!cols[field]) throw new Error(`Campo sconosciuto ${field}`);
    const a = r[field];
    if (value === null) return op === '=' ? isEmpty(a) : !isEmpty(a);
    if (a == null) return op === '!=';
    const x = a as string | number | boolean;
    const y = value as string | number | boolean;
    switch (op) {
      case '=':
        return x === y;
      case '!=':
        return x !== y;
      case '<':
        return x < y;
      case '<=':
        return x <= y;
      case '>':
        return x > y;
      default:
        return x >= y;
    }
  };
  const factor = (): ((r: Rec) => boolean) => {
    if (peek()?.t === 'lp') {
      p++;
      const e = expr();
      expect('rp');
      return e;
    }
    const field = expect('id').v as string;
    const op = expect('op').v as string;
    const value = expect('val').v;
    return cmp(field, op, value);
  };
  const term = () => {
    const parts = [factor()];
    while (peek()?.t === 'and') {
      p++;
      parts.push(factor());
    }
    return (r: Rec) => parts.every((f) => f(r));
  };
  const expr = (): ((r: Rec) => boolean) => {
    const parts = [term()];
    while (peek()?.t === 'or') {
      p++;
      parts.push(term());
    }
    return (r: Rec) => parts.some((f) => f(r));
  };
  if (!filter.trim()) return () => true;
  const fn = expr();
  if (p !== toks.length) throw new Error(`Filtro non valido: «${filter}»`);
  return fn;
}

/* ---------------- collection ---------------- */

const notFound = () => Object.assign(new Error('The requested resource wasn\'t found.'), { status: 404 });

class FakeCollection implements PbCollection {
  constructor(
    private readonly db: FakePocketBase,
    private readonly name: string,
  ) {}

  private get store() {
    defs(this.name);
    let m = this.db.data.get(this.name);
    if (!m) this.db.data.set(this.name, (m = new Map()));
    return m;
  }

  private out(r: Rec): Rec {
    return { collectionId: `pbc_${this.name}`, collectionName: this.name, ...structuredClone(r) };
  }

  private normalize(data: Rec, base?: Rec): Rec {
    const { cols } = defs(this.name);
    const rec: Rec = { ...(base ?? {}) };
    for (const [k, c] of Object.entries(cols)) {
      if (!(k in data)) {
        if (!base) rec[k] = c.type === 'int' ? (c.nullable ? null : 0) : c.type === 'bool' ? false : c.type === 'json' ? null : '';
        continue;
      }
      const v = data[k];
      if (c.type === 'timestamp' || c.type === 'date') {
        if (v !== '' && v != null && !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(String(v))) {
          throw Object.assign(new Error('Failed to create record.'), { status: 400, response: { data: { [k]: { code: 'validation_invalid_date' } } } });
        }
        rec[k] = v ?? '';
      } else if (c.type === 'int' && !c.nullable) rec[k] = v == null ? 0 : Number(v);
      else if (c.type === 'bool') rec[k] = !!v;
      else if (c.type === 'json' || c.type === 'int') rec[k] = v === undefined ? null : structuredClone(v); // int annullabile = campo json
      else rec[k] = v ?? '';
    }
    for (const k of Object.keys(data)) if (!cols[k]) throw new Error(`Campo sconosciuto ${this.name}.${k}`);
    return rec;
  }

  private unique(rec: Rec, ignoreId?: string) {
    const { unique } = defs(this.name);
    for (const set of unique) {
      if (set.some((c) => rec[c] === '' || rec[c] == null)) continue; // indici parziali
      for (const other of this.store.values()) {
        if (other.id === ignoreId) continue;
        if (set.every((c) => JSON.stringify(other[c]) === JSON.stringify(rec[c]))) {
          const data = Object.fromEntries(set.map((c) => [c, { code: 'validation_not_unique', message: 'Value must be unique.' }]));
          throw Object.assign(new Error('Failed to save record.'), { status: 400, response: { data } });
        }
      }
    }
  }

  private list(filter?: string, sort?: string): Rec[] {
    const { cols } = defs(this.name);
    const fn = compile(filter ?? '', cols);
    const rows = [...this.store.values()].filter(fn);
    if (sort) {
      const desc = sort.startsWith('-');
      const key = sort.replace(/^-/, '');
      if (!cols[key]) throw new Error(`Ordinamento su campo sconosciuto ${key}`);
      rows.sort((a, b) => {
        const x = a[key] as string | number;
        const y = b[key] as string | number;
        return (x < y ? -1 : x > y ? 1 : 0) * (desc ? -1 : 1);
      });
    }
    return rows;
  }

  async getOne(id: string) {
    const r = this.store.get(id);
    if (!r) throw notFound();
    return this.out(r);
  }

  async getList(page: number, perPage: number, options: { filter?: string; sort?: string; skipTotal?: boolean } = {}) {
    this.db.requests++;
    const all = this.list(options.filter, options.sort);
    return { items: all.slice((page - 1) * perPage, page * perPage).map((r) => this.out(r)), totalItems: options.skipTotal ? -1 : all.length };
  }

  async getFullList(options: { filter?: string; sort?: string } = {}) {
    this.db.requests++;
    return this.list(options.filter, options.sort).map((r) => this.out(r));
  }

  async create(data: Rec) {
    this.db.requests++;
    const id = String(data.id ?? '');
    if (!ID_PATTERN.test(id)) throw Object.assign(new Error('Failed to create record.'), { status: 400, response: { data: { id: { code: 'validation_invalid_format' } } } });
    if (this.store.has(id)) throw Object.assign(new Error('Failed to create record.'), { status: 400, response: { data: { id: { code: 'validation_not_unique' } } } });
    const rec = this.normalize(data);
    rec.id = id;
    this.unique(rec);
    this.store.set(id, rec);
    return this.out(rec);
  }

  async update(id: string, data: Rec) {
    this.db.requests++;
    const current = this.store.get(id);
    if (!current) throw notFound();
    const rec = this.normalize(data, current);
    this.unique(rec, id);
    this.store.set(id, rec);
    return this.out(rec);
  }

  async delete(id: string) {
    this.db.requests++;
    if (!this.store.delete(id)) throw notFound();
    return true;
  }
}

export class FakePocketBase implements PocketBaseLike {
  private readonly sdk = new PocketBase('http://pocketbase.invalid');
  readonly data = new Map<string, Map<string, Rec>>();
  requests = 0;

  filter(expr: string, params?: Record<string, unknown>) {
    return this.sdk.filter(expr, params);
  }

  collection(name: string): PbCollection {
    return new FakeCollection(this, name);
  }
}
