import { parseDeepLink } from '@bottega/shared';
import { describe, expect, it } from 'vitest';
import { processOutbox } from '../src/domain/jobs';
import { lastPushTo, registerPush, setup } from './helpers';

describe('chat di assistenza', () => {
  it('apre un ticket, il negozio risponde dal gestionale, il cliente riceve la push', async () => {
    const env = await setup();
    const token = await env.marco();
    const push = await registerPush(env, token);
    const t = await env.call('POST', '/v1/tickets', { token, body: { subject: 'Backup', category: 'device_help', message: 'Come faccio il backup?' } });
    expect(t.status).toBe(201);
    expect(t.body.messages[0].authorKind).toBe('system');
    await processOutbox(env.ctx);
    expect(env.gestionale.log.some((l) => l.kind === 'ticket.message')).toBe(true);

    const reply = await env.gest('POST', `/v1/integrations/gestionale/tickets/${t.body.id}/messages`, { body: 'Ciao Marco, ecco come fare.', authorName: 'Luca' });
    expect(reply.status).toBe(201);
    const p = lastPushTo(env, push)!;
    expect(p.body).not.toContain('ecco come fare'); // il testo della chat non va nella push
    expect(parseDeepLink(p.data.deepLink)).toBe(`/assistenza/${t.body.id}`);
    const detail = await env.call('GET', `/v1/tickets/${t.body.id}`, { token });
    expect(detail.body.messages.at(-1)).toMatchObject({ authorKind: 'staff', authorName: 'Luca' });
  });

  it('numeri di carta scritti in chat vengono mascherati con un avviso anti-truffa', async () => {
    const env = await setup();
    const token = await env.marco();
    const t = await env.call('POST', '/v1/tickets', { token, body: { subject: 'Pagamento', category: 'payment', message: 'Ciao' } });
    const res = await env.call('POST', `/v1/tickets/${t.body.id}/messages`, { token, body: { body: 'La mia carta è 4111 1111 1111 1111' } });
    const text = JSON.stringify(res.body.messages);
    expect(text).not.toContain('4111 1111 1111 1111');
    expect(res.body.messages.at(-1).authorKind).toBe('system');
    const stored = await env.store.table('ticket_messages').findMany({ ticket_id: t.body.id });
    expect(JSON.stringify(stored)).not.toContain('4111 1111 1111 1111');
  });

  it('valutazione solo a ticket chiuso', async () => {
    const env = await setup();
    const token = await env.marco();
    const t = await env.call('POST', '/v1/tickets', { token, body: { subject: 'X', category: 'device_help', message: 'Domanda' } });
    expect((await env.call('POST', `/v1/tickets/${t.body.id}/rating`, { token, body: { rating: 5 } })).status).toBe(409);
    await env.gest('POST', `/v1/integrations/gestionale/tickets/${t.body.id}/messages`, { body: 'Risolto', authorName: 'Luca', closeTicket: true });
    const rated = await env.call('POST', `/v1/tickets/${t.body.id}/rating`, { token, body: { rating: 5, comment: 'Gentilissimi' } });
    expect(rated.status).toBe(200);
  });
});
