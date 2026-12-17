import { Hono } from 'hono';
import { DiagnosisAnswersSchema, DiagnosisStartSchema } from '@bottega/shared';
import type { Ctx } from '../../domain/context';
import * as diagnosis from '../../domain/diagnosis';
import { NotEnabled } from '../../lib/errors';
import { actorOf, body, requireAuth, type AppEnv } from '../helpers';

export function diagnosisRoutes(ctx: Ctx) {
  const r = new Hono<AppEnv>();
  r.use('/diagnosis', requireAuth(ctx));
  r.use('/diagnosis/*', requireAuth(ctx));
  r.use('/diagnosis', async (c, next) => {
    if (c.req.method === 'POST' && ctx.config.AI_DRIVER === 'off') throw NotEnabled('La diagnosi guidata non è ancora attiva');
    await next();
  });
  r.get('/diagnosis', async (c) => c.json(await diagnosis.listDiagnoses(ctx, actorOf(c))));
  r.post('/diagnosis', async (c) => c.json(await diagnosis.startDiagnosis(ctx, actorOf(c), await body(c, DiagnosisStartSchema)), 201));
  r.get('/diagnosis/:id', async (c) => c.json(await diagnosis.getDiagnosis(ctx, actorOf(c), c.req.param('id'))));
  r.post('/diagnosis/:id/answers', async (c) => c.json(await diagnosis.answerDiagnosis(ctx, actorOf(c), c.req.param('id'), await body(c, DiagnosisAnswersSchema))));
  r.post('/diagnosis/:id/handoff', async (c) => c.json(await diagnosis.handoffDiagnosis(ctx, actorOf(c), c.req.param('id'))));
  return r;
}
