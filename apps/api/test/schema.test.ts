import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OUTPUTS, renderPocketBase, renderSql } from '../scripts/generate-schemas';
import { FOREIGN_KEYS } from '../src/infra/store/relations';
import { SCHEMA } from '../src/infra/store/schema';

const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

describe('schemi generati', () => {
  it('la migrazione Supabase e le collection PocketBase sono aggiornate (npm run schema:generate)', () => {
    expect(read(OUTPUTS.sql)).toBe(renderSql('init'));
    expect(read(OUTPUTS.sqlFase2)).toBe(renderSql('fase2'));
    expect(read(OUTPUTS.sqlAgente)).toBe(renderSql('agente'));
    expect(read(OUTPUTS.pocketbase)).toBe(renderPocketBase());
  });

  it('ogni tabella ha RLS attivo e nessuna policy pubblica', () => {
    const sql = read(OUTPUTS.sql) + read(OUTPUTS.sqlFase2) + read(OUTPUTS.sqlAgente);
    for (const t of Object.keys(SCHEMA)) {
      expect(sql).toContain(`create table public.${t} (`);
      expect(sql).toContain(`alter table public.${t} enable row level security;`);
    }
    expect(sql).not.toMatch(/create policy/i);
  });

  it('le collection PocketBase sono accessibili solo al superuser', () => {
    const cols = JSON.parse(read(OUTPUTS.pocketbase)) as Record<string, unknown>[];
    expect(cols.length).toBe(Object.keys(SCHEMA).length);
    for (const c of cols) for (const rule of ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule']) expect(c[rule]).toBeNull();
  });

  it('le chiavi esterne puntano a colonne esistenti', () => {
    for (const f of FOREIGN_KEYS) {
      expect(Object.keys(SCHEMA[f.table].columns), `${f.table}.${f.column}`).toContain(f.column);
      expect(SCHEMA[f.references]).toBeTruthy();
    }
  });
});
