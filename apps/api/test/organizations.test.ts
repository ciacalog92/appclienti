import { describe, expect, it } from 'vitest';
import { setup, type TestEnv } from './helpers';

const json = (env: TestEnv, token: string) => ({
  get: (p: string) => env.call('GET', `/v1${p}`, { token }),
  post: (p: string, body?: unknown) => env.call('POST', `/v1${p}`, { token, body: body ?? {} }),
  patch: (p: string, body: unknown) => env.call('PATCH', `/v1${p}`, { token, body }),
  del: (p: string) => env.call('DELETE', `/v1${p}`, { token }),
});

/** Giulia crea una famiglia, invita Marco come familiare e mette il suo iPhone nel gruppo assegnandolo a Marco. */
async function family(env: TestEnv, invite: { canApproveQuotes?: boolean; spendingLimitCents?: number | null } = {}) {
  const g = json(env, await env.giulia());
  const m = json(env, await env.marco());
  const org = await g.post('/orgs', { kind: 'family', name: 'Famiglia Rossi' });
  expect(org.status).toBe(201);
  const inv = await g.post(`/orgs/${org.body.id}/invites`, { label: 'Marco', role: 'member', ...invite });
  expect(inv.status).toBe(201);
  expect(inv.body.code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  const joined = await m.post('/invites/accept', { code: inv.body.code.toLowerCase() });
  expect(joined.status).toBe(200);
  const marcoMember = joined.body.members.find((x: { isMe: boolean }) => x.isMe);
  const added = await g.post(`/orgs/${org.body.id}/devices`, { deviceId: env.ids.iphone, assignedMemberId: marcoMember.id });
  expect(added.status).toBe(200);
  return { g, m, orgId: org.body.id as string, marcoMemberId: marcoMember.id as string, code: inv.body.code as string };
}

describe('famiglie e aziende', () => {
  it('invito monouso: il codice non viene salvato in chiaro e non si riusa', async () => {
    const env = await setup();
    const { orgId, code } = await family(env);
    const rows = await env.store.table('org_invites').findMany({ org_id: orgId });
    expect(JSON.stringify(rows)).not.toContain(code.replace('-', ''));
    // Rivedendo il gruppo il codice non c'è più.
    const g = json(env, await env.giulia());
    const detail = await g.get(`/orgs/${orgId}`);
    expect(JSON.stringify(detail.body)).not.toContain(code);
    expect(detail.body.members).toHaveLength(2);
    // Un terzo account non può riusarlo.
    const again = await json(env, await env.giulia()).post('/invites/accept', { code });
    expect(again.status).toBe(404);
  });

  it('il codice scade dopo 7 giorni e si può annullare', async () => {
    const env = await setup();
    const g = json(env, await env.giulia());
    const m = json(env, await env.marco());
    const org = (await g.post('/orgs', { kind: 'family', name: 'Casa' })).body;
    const a = (await g.post(`/orgs/${org.id}/invites`, { label: 'Nonna', role: 'member' })).body;
    const b = (await g.post(`/orgs/${org.id}/invites`, { label: 'Zio', role: 'member' })).body;
    expect((await g.del(`/orgs/${org.id}/invites/${b.id}`)).status).toBe(204);
    expect((await m.post('/invites/accept', { code: b.code })).status).toBe(404);
    env.clock.advance(8 * 24 * 3600_000);
    const m2 = json(env, await env.marco());
    expect((await m2.post('/invites/accept', { code: a.code })).status).toBe(404);
  });

  it('il familiare vede solo i dispositivi assegnati; gli estranei ricevono 404', async () => {
    const env = await setup();
    const { m, orgId } = await family(env);
    const devices = (await m.get('/devices')).body as { id: string }[];
    expect(devices.map((d) => d.id)).toContain(env.ids.iphone);
    expect(devices.map((d) => d.id)).not.toContain(env.ids.mac);
    expect((await m.get(`/devices/${env.ids.mac}`)).status).toBe(404);
    // Il familiare non gestisce il gruppo.
    expect((await m.patch(`/orgs/${orgId}`, { monthlyBudgetCents: 100 })).status).toBe(404);
    expect((await m.post(`/orgs/${orgId}/invites`, { label: 'X', role: 'member' })).status).toBe(404);
    const detail = (await m.get(`/orgs/${orgId}`)).body;
    expect(detail.spentThisMonthCents).toBeNull();
    expect(detail.invites).toEqual([]);
    // Un gruppo di cui non si fa parte risponde 404.
    const other = (await m.post('/orgs', { kind: 'business', name: 'Officina Bianchi' })).body;
    const g = json(env, await env.giulia());
    expect((await g.get(`/orgs/${other.id}`)).status).toBe(404);
    expect((await g.post(`/orgs/${other.id}/invites`, { label: 'X', role: 'employee' })).status).toBe(404);
  });

  it('sopra il limite del membro il preventivo va al responsabile, che lo approva', async () => {
    const env = await setup();
    const { g, m, orgId } = await family(env, { canApproveQuotes: true, spendingLimitCents: 10000 });
    const repairId = env.ids.repairQuote; // 154 € sull'iPhone ora assegnato a Marco
    const res = await m.post(`/repairs/${repairId}/quote/decision`, { quoteVersion: 1, decision: 'approve' });
    expect(res.status).toBe(200);
    expect(res.body.quote.status).toBe('pending');
    expect(res.body.quote.approval.status).toBe('pending');
    expect(res.body.quote.approval.reasonLabel).toMatch(/limite/);

    // Giulia riceve una notifica senza importi né nomi.
    const inbox = (await g.get('/notifications')).body.items as { type: string; title: string; body: string }[];
    const note = inbox.find((n) => n.type === 'approval.requested')!;
    expect(note).toBeTruthy();
    expect(`${note.title} ${note.body}`).not.toMatch(/€|\d{2,},|Marco/);

    const detail = (await g.get(`/orgs/${orgId}`)).body;
    expect(detail.pendingApprovals).toBe(1);
    const approval = detail.approvals[0];
    expect(approval.canDecide).toBe(true);
    expect(approval.amountCents).toBe(15400);
    // Marco non può decidere la propria richiesta.
    expect((await m.post(`/approvals/${approval.id}/decision`, { decision: 'approve' })).status).toBe(404);

    const ok = await g.post(`/approvals/${approval.id}/decision`, { decision: 'approve' });
    expect(ok.status).toBe(200);
    expect(ok.body.spentThisMonthCents).toBe(15400);
    const repair = (await m.get(`/repairs/${repairId}`)).body;
    expect(repair.quote.status).toBe('approved');
    expect(repair.quote.approval.status).toBe('approved');
    const marcoInbox = (await m.get('/notifications')).body.items as { type: string; body: string }[];
    expect(marcoInbox.some((n) => n.type === 'approval.decided' && /approvato/.test(n.body))).toBe(true);
    // Una seconda decisione è rifiutata.
    expect((await g.post(`/approvals/${approval.id}/decision`, { decision: 'reject' })).status).toBe(409);
  });

  it('il rifiuto del responsabile blocca una nuova approvazione del membro', async () => {
    const env = await setup();
    const { g, m, orgId } = await family(env, { canApproveQuotes: false });
    const repairId = env.ids.repairQuote;
    await m.post(`/repairs/${repairId}/quote/decision`, { quoteVersion: 1, decision: 'approve' });
    const approval = (await g.get(`/orgs/${orgId}`)).body.approvals[0];
    expect(approval.reasonLabel).toMatch(/ok del responsabile/);
    const no = await g.post(`/approvals/${approval.id}/decision`, { decision: 'reject', note: 'Aspettiamo il mese prossimo' });
    expect(no.status).toBe(200);
    const again = await m.post(`/repairs/${repairId}/quote/decision`, { quoteVersion: 1, decision: 'approve' });
    expect(again.status).toBe(409);
    const repair = (await m.get(`/repairs/${repairId}`)).body;
    expect(repair.quote.status).toBe('pending');
    expect(repair.quote.approval.note).toBe('Aspettiamo il mese prossimo');
    // Rifiutare resta sempre possibile.
    expect((await m.post(`/repairs/${repairId}/quote/decision`, { quoteVersion: 1, decision: 'reject' })).status).toBe(200);
  });

  it('il budget mensile del gruppo chiede l’ok anche sotto il limite personale', async () => {
    const env = await setup();
    const { g, m, orgId } = await family(env, { canApproveQuotes: true, spendingLimitCents: null });
    await g.patch(`/orgs/${orgId}`, { monthlyBudgetCents: 10000 });
    const res = await m.post(`/repairs/${env.ids.repairQuote}/quote/decision`, { quoteVersion: 1, decision: 'approve' });
    expect(res.body.quote.approval.reasonLabel).toMatch(/budget/);
    // Alzato il budget, Marco approva da solo (la richiesta in sospeso resta al responsabile).
    await g.patch(`/orgs/${orgId}`, { monthlyBudgetCents: 50000 });
    const direct = await m.post(`/repairs/${env.ids.repairQuote}/quote/decision`, { quoteVersion: 1, decision: 'approve' });
    expect(direct.status).toBe(200);
    expect(direct.body.quote.status).toBe('approved');
    const detail = (await g.get(`/orgs/${orgId}`)).body;
    expect(detail.approvals[0].status).toBe('approved');
    expect(detail.pendingApprovals).toBe(0);
  });

  it('il titolare approva sempre da sé', async () => {
    const env = await setup();
    const { g, orgId } = await family(env);
    await g.patch(`/orgs/${orgId}`, { monthlyBudgetCents: 100 });
    const res = await g.post(`/repairs/${env.ids.repairQuote}/quote/decision`, { quoteVersion: 1, decision: 'approve' });
    expect(res.body.quote.status).toBe('approved');
    expect(res.body.quote.approval).toBeNull();
  });

  it('rimuovere un membro gli toglie subito l’accesso e annulla le sue richieste', async () => {
    const env = await setup();
    const { g, m, orgId, marcoMemberId } = await family(env, { canApproveQuotes: false });
    await m.post(`/repairs/${env.ids.repairQuote}/quote/decision`, { quoteVersion: 1, decision: 'approve' });
    expect((await g.del(`/orgs/${orgId}/members/${marcoMemberId}`)).status).toBe(204);
    expect((await m.get(`/devices/${env.ids.iphone}`)).status).toBe(404);
    expect((await m.get(`/repairs/${env.ids.repairQuote}`)).status).toBe(404);
    expect((await m.get(`/orgs/${orgId}`)).status).toBe(404);
    const detail = (await g.get(`/orgs/${orgId}`)).body;
    expect(detail.members).toHaveLength(1);
    expect(detail.approvals[0].status).toBe('cancelled');
    // L'iPhone resta di Giulia, nel gruppo, senza assegnatario.
    expect(detail.devices[0].assignedMemberId).toBeNull();
  });

  it('il titolare non può uscire, il familiare sì; solo il titolare nomina amministratori', async () => {
    const env = await setup();
    const { g, m, orgId, marcoMemberId } = await family(env);
    const detail = (await g.get(`/orgs/${orgId}`)).body;
    const me = detail.members.find((x: { isMe: boolean }) => x.isMe);
    expect((await g.del(`/orgs/${orgId}/members/${me.id}`)).status).toBe(400);
    expect((await g.patch(`/orgs/${orgId}/members/${marcoMemberId}`, { role: 'employee' })).status).toBe(400);
    const promoted = await g.patch(`/orgs/${orgId}/members/${marcoMemberId}`, { role: 'admin' });
    expect(promoted.status).toBe(200);
    // Ora Marco, amministratore, vede anche il Mac di Giulia solo se è nel gruppo: non lo è.
    expect((await m.get(`/devices/${env.ids.mac}`)).status).toBe(404);
    expect((await m.del(`/orgs/${orgId}/members/${marcoMemberId}`)).status).toBe(204);
    expect((await m.get('/orgs')).body).toEqual([]);
  });

  it('chiudere il gruppo o cancellare l’account riporta i dispositivi ai proprietari', async () => {
    const env = await setup();
    const { g, m, orgId } = await family(env);
    expect((await g.del(`/orgs/${orgId}`)).status).toBe(204);
    const iphone = await env.store.table('devices').get(env.ids.iphone!);
    expect(iphone!.org_id).toBeNull();
    expect((await m.get(`/devices/${env.ids.iphone}`)).status).toBe(404);
    expect((await g.get(`/orgs/${orgId}`)).status).toBe(404);
  });

  it('una famiglia sola per titolare e ruoli coerenti con il tipo di gruppo', async () => {
    const env = await setup();
    const g = json(env, await env.giulia());
    const org = (await g.post('/orgs', { kind: 'family', name: 'Casa' })).body;
    expect((await g.post('/orgs', { kind: 'family', name: 'Altra' })).status).toBe(409);
    expect((await g.post(`/orgs/${org.id}/invites`, { label: 'Collega', role: 'employee' })).status).toBe(400);
    const biz = await g.post('/orgs', { kind: 'business', name: 'Studio Rossi' });
    expect(biz.status).toBe(201);
    expect(biz.body.myRoleLabel).toBe('Titolare');
    expect((await g.post(`/orgs/${biz.body.id}/invites`, { label: 'Anna', role: 'employee', spendingLimitCents: 20000 })).status).toBe(201);
  });

  it('non si mette nel gruppo un dispositivo altrui', async () => {
    const env = await setup();
    const g = json(env, await env.giulia());
    const org = (await g.post('/orgs', { kind: 'family', name: 'Casa' })).body;
    const marcoPhone = (await env.store.table('devices').findOne({ owner_user_id: env.ids.marco }))!;
    expect((await g.post(`/orgs/${org.id}/devices`, { deviceId: marcoPhone.id })).status).toBe(404);
  });

  it('i dati demo includono una famiglia con una richiesta in attesa', async () => {
    const env = await setup({ family: true });
    const g = json(env, await env.giulia());
    const orgs = (await g.get('/orgs')).body;
    expect(orgs).toHaveLength(1);
    expect(orgs[0].pendingApprovals).toBe(1);
    const m = json(env, await env.marco());
    const repair = (await m.get(`/repairs/${env.ids.repairFamily}`)).body;
    expect(repair.quote.approval.status).toBe('pending');
  });
});
