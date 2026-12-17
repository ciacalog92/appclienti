import { DOCUMENT_KIND_LABELS, formatDate, formatEuro, type DocumentDTO, type DocumentKind, type SignedLinkDTO } from '@bottega/shared';
import { hmacHex, safeEqual, uuid } from '../lib/crypto';
import { NotFound } from '../lib/errors';
import { MINUTE } from '../lib/time';
import { renderPdf, type PdfSection } from '../infra/pdf';
import type { DocumentRow } from '../infra/store/schema';
import { nowIso, type Actor, type Ctx } from './context';
import { accessibleRepairs, requireDocument } from './policy';

export const LEGAL_FOOTER =
  'Bottega Tech · Siena — Negozio indipendente: non è un centro di assistenza autorizzato Apple. ' +
  'Apple, iPhone, iPad, Mac e Apple Watch sono marchi di Apple Inc., citati solo per indicare i dispositivi riparati.';

export function toDocumentDTO(d: DocumentRow): DocumentDTO {
  return {
    id: d.id,
    kind: d.kind,
    kindLabel: DOCUMENT_KIND_LABELS[d.kind],
    title: d.title,
    issuedAt: d.issued_at,
    deviceId: d.device_id,
    repairId: d.repair_id,
    sizeBytes: d.size_bytes,
    mime: d.mime,
  };
}

export async function storeDocument(
  ctx: Ctx,
  d: {
    ownerUserId: string;
    kind: DocumentKind;
    title: string;
    bytes: Uint8Array;
    mime: string;
    deviceId?: string | null;
    repairId?: string | null;
    paymentId?: string | null;
    issuedAt?: string;
    gestionaleRef?: string | null;
    fiscal?: boolean;
  },
): Promise<DocumentRow> {
  const id = uuid();
  const fileKey = `${d.ownerUserId}/${id}`;
  await ctx.files.put(fileKey, d.bytes, d.mime);
  return ctx.store.table('documents').insert({
    id,
    owner_user_id: d.ownerUserId,
    device_id: d.deviceId ?? null,
    repair_id: d.repairId ?? null,
    payment_id: d.paymentId ?? null,
    kind: d.kind,
    title: d.title,
    file_key: fileKey,
    mime: d.mime,
    size_bytes: d.bytes.byteLength,
    issued_at: d.issuedAt ?? nowIso(ctx),
    gestionale_ref: d.gestionaleRef ?? null,
    fiscal: d.fiscal ?? (d.kind === 'invoice' || d.kind === 'receipt'),
    created_at: nowIso(ctx),
  });
}

export async function generatePdfDocument(
  ctx: Ctx,
  d: {
    ownerUserId: string;
    kind: DocumentKind;
    title: string;
    subtitle?: string;
    sections: PdfSection[];
    deviceId?: string | null;
    repairId?: string | null;
    paymentId?: string | null;
  },
): Promise<DocumentRow> {
  const bytes = await renderPdf({ title: d.title, subtitle: d.subtitle, sections: d.sections, footer: LEGAL_FOOTER, demo: ctx.config.DEMO_MODE });
  return storeDocument(ctx, { ...d, bytes, mime: 'application/pdf' });
}

export async function listDocuments(ctx: Ctx, actor: Actor): Promise<DocumentDTO[]> {
  const t = ctx.store.table('documents');
  const own = await t.findMany({ owner_user_id: actor.userId });
  const repairIds = (await accessibleRepairs(ctx, actor.userId)).filter((r) => r.customer_user_id !== actor.userId).map((r) => r.id);
  const shared = repairIds.length ? await t.findMany({ repair_id: { in: repairIds } }) : [];
  const all = new Map<string, DocumentRow>();
  for (const d of [...own, ...shared]) all.set(d.id, d);
  return [...all.values()].sort((a, b) => b.issued_at.localeCompare(a.issued_at)).map(toDocumentDTO);
}

/* ---------------- link firmati a scadenza ---------------- */

function signature(ctx: Ctx, scope: string, id: string, exp: number): string {
  return hmacHex(ctx.config.linkSigningSecret, `${scope}:${id}:${exp}`);
}

export function signedUrl(ctx: Ctx, scope: 'doc' | 'ics', id: string, path: string, ttlMs: number): SignedLinkDTO {
  const exp = Math.floor((ctx.clock.now().getTime() + ttlMs) / 1000);
  const url = new URL(path, ctx.config.PUBLIC_BASE_URL);
  url.searchParams.set('exp', String(exp));
  url.searchParams.set('sig', signature(ctx, scope, id, exp));
  return { url: url.toString(), expiresAt: new Date(exp * 1000).toISOString() };
}

export function verifySignedUrl(ctx: Ctx, scope: 'doc' | 'ics', id: string, exp: string | undefined, sig: string | undefined): boolean {
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  if (Number(exp) * 1000 < ctx.clock.now().getTime()) return false;
  return safeEqual(signature(ctx, scope, id, Number(exp)), sig);
}

export async function createDocumentLink(ctx: Ctx, actor: Actor, documentId: string): Promise<SignedLinkDTO> {
  const doc = await requireDocument(ctx, actor.userId, documentId);
  return signedUrl(ctx, 'doc', doc.id, `/v1/public/documents/${doc.id}`, 5 * MINUTE);
}

export async function readDocumentFile(ctx: Ctx, documentId: string): Promise<{ bytes: Uint8Array; mime: string; filename: string }> {
  const doc = await ctx.store.table('documents').get(documentId);
  if (!doc) throw NotFound('Documento non trovato');
  const file = await ctx.files.get(doc.file_key);
  if (!file) throw NotFound('File non disponibile');
  const ext = doc.mime === 'application/pdf' ? 'pdf' : doc.mime === 'image/png' ? 'png' : 'jpg';
  const safe = doc.title.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'documento';
  return { bytes: file.bytes, mime: doc.mime, filename: `${safe}.${ext}` };
}

/* ---------------- modelli di documento ---------------- */

export function receiptSections(p: {
  customerName: string;
  description: string;
  amountCents: number;
  method: string;
  paidAt: string;
}): PdfSection[] {
  return [
    {
      heading: 'Dettagli',
      rows: [
        ['Cliente', p.customerName],
        ['Descrizione', p.description],
        ['Data', formatDate(p.paidAt)],
        ['Metodo', p.method],
        ['Importo (IVA inclusa)', formatEuro(p.amountCents)],
        ['Stato', 'Pagato'],
      ],
    },
    {
      paragraphs: [
        'Questa è una copia di cortesia del pagamento. La fattura elettronica viene emessa dal negozio tramite il Sistema di Interscambio ed è consultabile nel tuo cassetto fiscale.',
      ],
    },
  ];
}
