import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { authHeader, internalServiceHeader, makeUser, seedPlans, type FakeUser } from './helpers/auth';
import {
  findWiremockRequests,
  resetWiremock,
  stubAuthUserByEmail,
  stubAuthUserById,
  stubAuthUsersBatch,
  stubNotificationServiceAccept,
} from './helpers/wiremock';

let app: FastifyInstance;
let prisma: PrismaClient;
const WIREMOCK_URL = process.env.AUTH_SERVICE_URL ?? 'http://localhost:8088';

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
  await resetWiremock(WIREMOCK_URL);
});

type FamilySetup = { owner: FakeUser; invitee: FakeUser };

async function setupFamilyOwnerAndInvitee(options: { viaTrial?: boolean } = {}): Promise<FamilySetup> {
  await seedPlans(prisma);
  const owner = makeUser(app);
  const inviteeId = randomUUID();
  const invitee = makeUser(app, { userId: inviteeId, email: `invitee-${inviteeId.slice(0, 8)}@integration.test` });
  const now = new Date().toISOString();
  const inviteeSnapshot = {
    id: invitee.userId,
    email: invitee.email,
    deletedAt: null,
    purgeScheduledAt: null,
    createdAt: now,
    updatedAt: now,
  };

  await stubAuthUserByEmail(WIREMOCK_URL, inviteeSnapshot);
  await stubAuthUserById(WIREMOCK_URL, inviteeSnapshot);
  await stubAuthUsersBatch(WIREMOCK_URL, [
    { id: owner.userId, email: owner.email, displayName: 'Dona' },
    { id: invitee.userId, email: invitee.email, displayName: 'Convidado' },
  ]);
  await stubNotificationServiceAccept(WIREMOCK_URL);

  if (options.viaTrial) {
    const trial = await app.inject({
      method: 'POST',
      url: '/subscriptions/trial',
      headers: authHeader(owner.token),
      payload: { planType: 'FAMILY' },
    });
    expect(trial.statusCode).toBe(201);
  } else {
    await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(owner.token),
      payload: { planType: 'FAMILY' },
    });
  }

  return { owner, invitee };
}

async function invite({ owner, invitee }: FamilySetup): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/subscriptions/family/invite',
    headers: authHeader(owner.token),
    payload: { email: invitee.email },
  });
  expect(res.statusCode).toBe(201);
  return res.json().memberId;
}

async function getInternalFamily(userId: string) {
  return app.inject({
    method: 'GET',
    url: `/internal/subscriptions/${userId}/family`,
    headers: internalServiceHeader('core-finance-service'),
  });
}

describe('Jornada usuário: ciclo completo do grupo familiar', () => {
  it('convidado recebe aviso, vê o convite, aceita, lista o grupo e sai', async () => {
    const setup = await setupFamilyOwnerAndInvitee();
    const { owner, invitee } = setup;
    const memberId = await invite(setup);

    const notifications = await findWiremockRequests(WIREMOCK_URL, '/internal/notifications');
    expect(notifications.some((entry) => entry.request.bodyAsJson?.templateKey === 'family-invite')).toBe(true);

    const invites = await app.inject({
      method: 'GET',
      url: '/subscriptions/family/invites',
      headers: authHeader(invitee.token),
    });
    expect(invites.statusCode).toBe(200);
    expect(invites.json().invites).toEqual([
      expect.objectContaining({ memberId, ownerId: owner.userId, ownerName: 'Dona' }),
    ]);

    const ownerView = await app.inject({
      method: 'GET',
      url: '/subscriptions/family',
      headers: authHeader(owner.token),
    });
    expect(ownerView.json().group).toMatchObject({ isOwner: true, isActive: true });
    expect(ownerView.json().group.members).toEqual([
      expect.objectContaining({ role: 'OWNER', userId: owner.userId, displayName: 'Dona' }),
      expect.objectContaining({ role: 'MEMBER', userId: invitee.userId, status: 'PENDING' }),
    ]);

    // Pendente ainda nao compartilha dados.
    expect((await getInternalFamily(owner.userId)).json().memberIds).toEqual([owner.userId]);

    const accept = await app.inject({
      method: 'POST',
      url: `/subscriptions/family/accept/${memberId}`,
      headers: authHeader(invitee.token),
    });
    expect(accept.statusCode).toBe(200);

    const memberView = await app.inject({
      method: 'GET',
      url: '/subscriptions/family',
      headers: authHeader(invitee.token),
    });
    expect(memberView.json().group).toMatchObject({ isOwner: false, ownerId: owner.userId });

    const internal = await getInternalFamily(owner.userId);
    expect(internal.statusCode).toBe(200);
    expect([...internal.json().memberIds].sort()).toEqual([owner.userId, invitee.userId].sort());

    const leave = await app.inject({
      method: 'POST',
      url: '/subscriptions/family/leave',
      headers: authHeader(invitee.token),
    });
    expect(leave.statusCode).toBe(200);

    expect((await getInternalFamily(invitee.userId)).json()).toEqual({
      userId: invitee.userId,
      familyGroupId: null,
      memberIds: [invitee.userId],
    });

    const me = await app.inject({
      method: 'GET',
      url: '/subscriptions/me',
      headers: authHeader(invitee.token),
    });
    expect(me.json()).toMatchObject({ isFamilyMember: false, effectivePlanType: 'FREE' });
  });

  it('convidado recusa o convite e ele some da lista', async () => {
    const setup = await setupFamilyOwnerAndInvitee();
    const memberId = await invite(setup);

    const decline = await app.inject({
      method: 'POST',
      url: `/subscriptions/family/invites/${memberId}/decline`,
      headers: authHeader(setup.invitee.token),
    });
    expect(decline.statusCode).toBe(200);

    const invites = await app.inject({
      method: 'GET',
      url: '/subscriptions/family/invites',
      headers: authHeader(setup.invitee.token),
    });
    expect(invites.json().invites).toEqual([]);

    const again = await app.inject({
      method: 'POST',
      url: `/subscriptions/family/invites/${memberId}/decline`,
      headers: authHeader(setup.invitee.token),
    });
    expect(again.statusCode).toBe(404);
  });

  it('downgrade do dono isola os dados do membro', async () => {
    const setup = await setupFamilyOwnerAndInvitee();
    const memberId = await invite(setup);
    await app.inject({
      method: 'POST',
      url: `/subscriptions/family/accept/${memberId}`,
      headers: authHeader(setup.invitee.token),
    });

    await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(setup.owner.token),
      payload: { planType: 'FREE' },
    });

    expect((await getInternalFamily(setup.invitee.userId)).json()).toMatchObject({
      familyGroupId: null,
      memberIds: [setup.invitee.userId],
    });

    const ownerView = await app.inject({
      method: 'GET',
      url: '/subscriptions/family',
      headers: authHeader(setup.owner.token),
    });
    expect(ownerView.json().group).toMatchObject({ isActive: false });
  });

  it('membro ativo de outro grupo nao ativa trial Familia (bug 10)', async () => {
    const setup = await setupFamilyOwnerAndInvitee();
    const memberId = await invite(setup);
    const accept = await app.inject({
      method: 'POST',
      url: `/subscriptions/family/accept/${memberId}`,
      headers: authHeader(setup.invitee.token),
    });
    expect(accept.statusCode).toBe(200);

    const trial = await app.inject({
      method: 'POST',
      url: '/subscriptions/trial',
      headers: authHeader(setup.invitee.token),
      payload: { planType: 'FAMILY' },
    });
    expect(trial.statusCode).toBe(409);
    expect(trial.json()).toEqual({
      message: 'Saia do grupo familiar do qual você participa antes de ativar o trial Família.',
    });

    const sub = await prisma.userSubscription.findUnique({ where: { userId: setup.invitee.userId } });
    expect(sub?.hadTrial).toBe(false);
  });

  it('sem grupo: sair retorna 404, grupo é null e o endpoint interno exige service token', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);

    const leave = await app.inject({
      method: 'POST',
      url: '/subscriptions/family/leave',
      headers: authHeader(user.token),
    });
    expect(leave.statusCode).toBe(404);

    const group = await app.inject({
      method: 'GET',
      url: '/subscriptions/family',
      headers: authHeader(user.token),
    });
    expect(group.json()).toEqual({ group: null });

    const internal = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${user.userId}/family`,
    });
    expect(internal.statusCode).toBe(401);
  });

  it('membro deixa de herdar FAMILY quando o trial Família do dono vence', async () => {
    const setup = await setupFamilyOwnerAndInvitee({ viaTrial: true });
    const memberId = await invite(setup);
    const accept = await app.inject({
      method: 'POST',
      url: `/subscriptions/family/accept/${memberId}`,
      headers: authHeader(setup.invitee.token),
    });
    expect(accept.statusCode).toBe(200);

    const during = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(setup.invitee.token) });
    expect(during.json()).toMatchObject({ effectivePlanType: 'FAMILY', isFamilyMember: true });

    await prisma.userSubscription.update({
      where: { userId: setup.owner.userId },
      data: { trialEndsAt: new Date(Date.now() - 60_000) },
    });
    const { redis } = await import('../../lib/redis');
    await redis.del(`subscription:${setup.invitee.userId}`);

    const after = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(setup.invitee.token) });
    expect(after.json()).toMatchObject({ effectivePlanType: 'FREE', isFamilyMember: false });
  });
});
