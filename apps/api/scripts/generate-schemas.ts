/**
 * Genera dalla definizione unica (`src/infra/store/schema.ts` + `relations.ts`):
 *  - `supabase/migrations/0001_init.sql`  (Postgres / Supabase, tabelle Fase 1)
 *  - `supabase/migrations/0002_fase2.sql` (tabelle aggiunte dalla Fase 2)
 *  - `supabase/migrations/0003_agente.sql` (agente clienti WhatsApp + chat sito)
 *  - `pocketbase/collections.json`         (PocketBase ≥ 0.23, Impostazioni → Importa collection)
 *
 * Uso: npm run schema:generate -w @bottega/api
 * Un test verifica che i file nel repository siano aggiornati.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FOREIGN_KEYS, INDEXES } from '../src/infra/store/relations';
import { AGENT_TABLES, PHASE_2_TABLES, SCHEMA, type ColType, type TableName } from '../src/infra/store/schema';
import { PB_PREFIX, pbFieldType } from '../src/infra/store/pocketbase';

type ColDef = { type: ColType; nullable: boolean; values?: readonly string[]; initialValues?: readonly string[] };
const tables = Object.keys(SCHEMA) as TableName[];
const phase2 = tables.filter((t) => PHASE_2_TABLES.includes(t));
const agent = tables.filter((t) => AGENT_TABLES.includes(t));
const phase1 = tables.filter((t) => !PHASE_2_TABLES.includes(t) && !AGENT_TABLES.includes(t));
const columnsOf = (t: TableName) => Object.entries(SCHEMA[t].columns as Record<string, ColDef>);

const PG_TYPES: Record<ColType, string> = {
  uuid: 'uuid',
  text: 'text',
  int: 'integer',
  bool: 'boolean',
  timestamp: 'timestamptz',
  date: 'date',
  json: 'jsonb',
};

const TABLE_COMMENTS: Partial<Record<TableName, string>> = {
  users: 'Clienti. La cancellazione account anonimizza la riga (deleted_at) per conservare i documenti fiscali.',
  sessions: 'Sessioni: refresh token ruotati, salvati solo come hash SHA-256.',
  otp_challenges: 'Codici OTP: solo hash con pepper; destinazione cifrata. Cancellati dopo 24 ore.',
  devices: 'Passaporto del dispositivo. Seriale e IMEI cifrati AES-256-GCM dall’API; in chiaro solo le ultime 4 cifre.',
  repairs: 'Stato autorevole dal gestionale; version per la concorrenza ottimistica.',
  payments: 'Nessun dato di carta: solo riferimenti del provider (Stripe) e importi calcolati dal server.',
  plans: 'Piani di assistenza del negozio (non assicurativi). Prezzi modificabili qui senza aggiornare l’app.',
  notifications: 'Centro notifiche: ogni push ha qui la sua copia. Mai dati sensibili nel testo.',
  consents: 'Registro dei consensi, solo in aggiunta (append-only).',
  audit_log: 'Registro delle operazioni sensibili. Conservazione 12 mesi.',
  outbox: 'Messaggi verso il gestionale (consegna affidabile con nuovi tentativi).',
  org_invites: 'Inviti a famiglia o azienda: solo l’hash del codice monouso, valido 7 giorni.',
  approval_requests: 'Richieste al responsabile per preventivi oltre il limite del membro o il budget mensile.',
  diagnosis_sessions: 'Diagnosi AI guidate. Descrizione con numeri di carta mascherati; nessun prezzo generato dal modello.',
  agent_contacts: 'Agente clienti: contatti WhatsApp/chat. Telefono solo come HMAC e cifrato AES-256-GCM; anonimizzabile su richiesta.',
  agent_consents: 'Agente clienti: consensi separati servizio/marketing/media, solo in aggiunta.',
  agent_conversations: 'Agente clienti: conversazioni, stato bot/pausa/umano e finestra 24 ore.',
  agent_messages: 'Agente clienti: messaggi già ripuliti da dati sensibili, con costo e modello AI. Conservazione 12 mesi.',
  agent_inbound_events: 'Agente clienti: coda eventi in entrata, chiave di idempotenza unica, payload cifrato.',
  agent_outbox: 'Agente clienti: messaggi in uscita con retry, bozze da approvare e blocco fuori finestra.',
  agent_media: 'Agente clienti: foto/video/audio in storage privato, scadenza 30 giorni.',
  agent_tool_calls: 'Agente clienti: audit di ogni strumento chiamato dall’agente (input ripulito).',
  agent_bookings: 'Agente clienti: appuntamenti presi in chat; codice di gestione solo come hash.',
};

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

export function renderSql(migration: 'init' | 'fase2' | 'agente' = 'init'): string {
  const only = migration === 'init' ? phase1 : migration === 'fase2' ? phase2 : agent;
  const out: string[] = [
    migration === 'init'
      ? '-- Bottega Tech · App clienti · schema Fase 1 (Supabase / Postgres)'
      : migration === 'fase2'
        ? '-- Bottega Tech · App clienti · tabelle aggiunte dalla Fase 2 (dopo 0001_init.sql)'
        : '-- Bottega Tech · Agente clienti WhatsApp + chat sito (dopo 0002_fase2.sql). Solo aggiunte, nessun DROP.',
    '-- GENERATO da apps/api/scripts/generate-schemas.ts: non modificare a mano.',
    '-- Fonte: apps/api/src/infra/store/schema.ts e relations.ts.',
    '--',
    '-- Accesso: solo l’API del negozio, con la chiave service_role. RLS attivo e',
    '-- nessuna policy: l’app e la chiave anon non possono leggere né scrivere.',
    '',
    'begin;',
    '',
  ];
  for (const t of only) {
    const lines: string[] = [];
    for (const [name, col] of columnsOf(t)) {
      let line = `  ${name} ${PG_TYPES[col.type]}`;
      if (name === 'id') line += ' primary key';
      else if (!col.nullable) line += ' not null';
      const allowed = migration === 'init' ? (col.initialValues ?? col.values) : col.values;
      if (allowed) line += ` check (${name} in (${allowed.map(q).join(', ')}))`;
      lines.push(line);
    }
    for (const set of SCHEMA[t].unique) lines.push(`  constraint ${t}_${set.join('_')}_key unique (${set.join(', ')})`);
    out.push(`create table public.${t} (\n${lines.join(',\n')}\n);`);
    if (TABLE_COMMENTS[t]) out.push(`comment on table public.${t} is ${q(TABLE_COMMENTS[t]!)};`);
    out.push('');
  }

  if (migration === 'fase2') {
    out.push('-- Valori ammessi aggiunti a tabelle della Fase 1');
    for (const t of phase1) {
      for (const [name, col] of columnsOf(t)) {
        if (!col.initialValues || !col.values) continue;
        out.push(`alter table public.${t} drop constraint ${t}_${name}_check;`);
        out.push(`alter table public.${t} add constraint ${t}_${name}_check check (${name} in (${col.values.map(q).join(', ')}));`);
      }
    }
    out.push('');
  }
  out.push('-- Chiavi esterne (dopo le tabelle: payments ↔ documents si riferiscono a vicenda)');
  for (const f of FOREIGN_KEYS.filter((k) => only.includes(k.table))) {
    out.push(
      `alter table public.${f.table} add constraint ${f.table}_${f.column}_fkey foreign key (${f.column}) references public.${f.references} (id) on delete ${f.onDelete};`,
    );
  }
  out.push('', '-- Indici di ricerca');
  for (const [t, cols] of INDEXES.filter(([it]) => only.includes(it))) out.push(`create index ${t}_${cols.join('_')}_idx on public.${t} (${cols.join(', ')});`);

  out.push(
    '',
    '-- Nessun accesso diretto dall’app: RLS attivo senza policy, privilegi revocati.',
    '-- Solo l’API (service_role) legge e scrive: i progetti Supabase recenti non le danno più questi permessi da soli.',
  );
  for (const t of only) {
    out.push(`alter table public.${t} enable row level security;`);
    out.push(`revoke all on public.${t} from anon, authenticated;`);
    out.push(`grant select, insert, update, delete on public.${t} to service_role;`);
  }
  if (migration === 'init') {
    out.push(
      '',
      '-- Bucket privato per PDF e allegati (solo link firmati generati dall’API)',
      "insert into storage.buckets (id, name, public) values ('documents', 'documents', false) on conflict (id) do nothing;",
    );
  }
  out.push('', 'commit;', '');
  return out.join('\n');
}

/* ------------------------------------------------------------------ */

const fieldId = (t: string, name: string) => `f_${t}_${name}`.slice(0, 100);
const collectionId = (t: string) => `pbc_${PB_PREFIX}${t}`;

export function renderPocketBase(): string {
  const collections = tables.map((t) => {
    const fks = new Map(FOREIGN_KEYS.filter((f) => f.table === t).map((f) => [f.column, f]));
    const fields = columnsOf(t).map(([name, col]) => {
      const base = { id: fieldId(t, name), name, system: name === 'id', hidden: false, presentable: false };
      if (name === 'id') {
        return { ...base, type: 'text', primaryKey: true, required: true, min: 36, max: 36, pattern: '^[0-9a-f-]{36}$', autogeneratePattern: '' };
      }
      const fk = fks.get(name);
      if (fk) {
        return {
          ...base,
          type: 'relation',
          required: !col.nullable,
          collectionId: collectionId(fk.references),
          cascadeDelete: fk.onDelete === 'cascade',
          minSelect: 0,
          maxSelect: 1,
        };
      }
      if (col.values) return { ...base, type: 'select', required: false, maxSelect: 1, values: [...col.values] };
      switch (pbFieldType(col.type, col.nullable)) {
        case 'number':
          return { ...base, type: 'number', required: false, onlyInt: true, min: null, max: null };
        case 'bool':
          return { ...base, type: 'bool', required: false };
        case 'date':
          return { ...base, type: 'date', required: !col.nullable, min: '', max: '' };
        case 'json':
          return { ...base, type: 'json', required: false, maxSize: 2_000_000 };
        default:
          return { ...base, type: 'text', required: false, primaryKey: false, min: 0, max: 20_000, pattern: '', autogeneratePattern: '' };
      }
    });
    const cols = SCHEMA[t].columns as Record<string, ColDef>;
    const name = PB_PREFIX + t;
    const indexes = [
      ...SCHEMA[t].unique.map((set) => {
        // PocketBase salva '' al posto di NULL: l'unicità vale solo sui valori presenti.
        const partial = set.filter((c) => cols[c]!.nullable).map((c) => `\`${c}\` != ''`);
        return `CREATE UNIQUE INDEX \`idx_${name}_${set.join('_')}\` ON \`${name}\` (${set.map((c) => `\`${c}\``).join(', ')})${partial.length ? ` WHERE ${partial.join(' AND ')}` : ''}`;
      }),
      ...INDEXES.filter(([it]) => it === t).map(([, set]) => `CREATE INDEX \`idx_${name}_${set.join('_')}\` ON \`${name}\` (${set.map((c) => `\`${c}\``).join(', ')})`),
    ];
    return {
      id: collectionId(t),
      name,
      type: 'base',
      system: false,
      // Regole null = solo superuser: l'app passa sempre dall'API.
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields,
      indexes,
    };
  });
  return JSON.stringify(collections, null, 2) + '\n';
}

export const OUTPUTS = {
  sql: 'supabase/migrations/0001_init.sql',
  sqlFase2: 'supabase/migrations/0002_fase2.sql',
  sqlAgente: 'supabase/migrations/0003_agente.sql',
  pocketbase: 'pocketbase/collections.json',
};

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [kind, rel] of Object.entries(OUTPUTS)) {
    const file = join(root, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, kind === 'sql' ? renderSql('init') : kind === 'sqlFase2' ? renderSql('fase2') : kind === 'sqlAgente' ? renderSql('agente') : renderPocketBase());
    console.log(`scritto ${rel}`);
  }
}
