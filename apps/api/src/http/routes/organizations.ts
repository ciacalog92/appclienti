import { Hono } from 'hono';
import {
  ApprovalDecisionSchema,
  InviteAcceptSchema,
  MemberUpdateSchema,
  OrgCreateSchema,
  OrgDeviceAddSchema,
  OrgDeviceAssignSchema,
  OrgInviteSchema,
  OrgUpdateSchema,
} from '@bottega/shared';
import type { Ctx } from '../../domain/context';
import * as orgs from '../../domain/organizations';
import { actorOf, body, requireAuth, type AppEnv } from '../helpers';

export function organizationRoutes(ctx: Ctx) {
  const r = new Hono<AppEnv>();
  for (const p of ['/orgs', '/orgs/*', '/invites/*', '/approvals/*']) r.use(p, requireAuth(ctx));

  r.get('/orgs', async (c) => c.json(await orgs.listOrgs(ctx, actorOf(c))));
  r.post('/orgs', async (c) => c.json(await orgs.createOrg(ctx, actorOf(c), await body(c, OrgCreateSchema)), 201));
  r.get('/orgs/:id', async (c) => c.json(await orgs.getOrg(ctx, actorOf(c), c.req.param('id'))));
  r.patch('/orgs/:id', async (c) => c.json(await orgs.updateOrg(ctx, actorOf(c), c.req.param('id'), await body(c, OrgUpdateSchema))));
  r.delete('/orgs/:id', async (c) => {
    await orgs.closeOrg(ctx, actorOf(c), c.req.param('id'));
    return c.body(null, 204);
  });

  r.post('/orgs/:id/invites', async (c) => c.json(await orgs.createInvite(ctx, actorOf(c), c.req.param('id'), await body(c, OrgInviteSchema)), 201));
  r.delete('/orgs/:id/invites/:inviteId', async (c) => {
    await orgs.revokeInvite(ctx, actorOf(c), c.req.param('id'), c.req.param('inviteId'));
    return c.body(null, 204);
  });
  r.post('/invites/accept', async (c) => c.json(await orgs.acceptInvite(ctx, actorOf(c), (await body(c, InviteAcceptSchema)).code)));

  r.patch('/orgs/:id/members/:memberId', async (c) =>
    c.json(await orgs.updateMember(ctx, actorOf(c), c.req.param('id'), c.req.param('memberId'), await body(c, MemberUpdateSchema))),
  );
  r.delete('/orgs/:id/members/:memberId', async (c) => {
    await orgs.removeMember(ctx, actorOf(c), c.req.param('id'), c.req.param('memberId'));
    return c.body(null, 204);
  });

  r.post('/orgs/:id/devices', async (c) => {
    const input = await body(c, OrgDeviceAddSchema);
    return c.json(await orgs.addDevice(ctx, actorOf(c), c.req.param('id'), input.deviceId, input.assignedMemberId));
  });
  r.patch('/orgs/:id/devices/:deviceId', async (c) =>
    c.json(await orgs.assignDevice(ctx, actorOf(c), c.req.param('id'), c.req.param('deviceId'), (await body(c, OrgDeviceAssignSchema)).assignedMemberId)),
  );
  r.delete('/orgs/:id/devices/:deviceId', async (c) => c.json(await orgs.removeDevice(ctx, actorOf(c), c.req.param('id'), c.req.param('deviceId'))));

  r.post('/approvals/:id/decision', async (c) => c.json(await orgs.decideApproval(ctx, actorOf(c), c.req.param('id'), await body(c, ApprovalDecisionSchema))));
  return r;
}
