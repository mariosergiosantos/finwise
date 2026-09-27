import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, makeUser } from './helpers/auth';
import { proFeatures, resetWiremock, stubBillingFeatures } from './helpers/wiremock';

let app: FastifyInstance;
let prisma: PrismaClient;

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

describe('Jornada: revogacao de token apos soft-delete (achado 7)', () => {
  it('conta ativa (sem marca de revogacao) segue acessando normalmente', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    const res = await app.inject({
      method: 'GET',
      url: '/accounts',
      headers: authHeader(user.token),
    });

    expect(res.statusCode).toBe(200);
  });

  it('token de conta soft-deletada (marca revoked_user no Redis) recebe 401', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    const { redis } = await import('../../lib/redis');
    await redis.set(`revoked_user:${user.userId}`, '1', 'EX', 900);

    const res = await app.inject({
      method: 'GET',
      url: '/accounts',
      headers: authHeader(user.token),
    });

    expect(res.statusCode).toBe(401);
  });
});
