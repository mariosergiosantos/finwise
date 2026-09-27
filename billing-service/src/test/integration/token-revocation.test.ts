import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { authHeader, makeUser, seedPlans } from './helpers/auth';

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
});

describe('Jornada: revogacao de token apos soft-delete (achado 7, extensao billing)', () => {
  it('conta ativa (sem marca de revogacao) segue acessando normalmente', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);

    const res = await app.inject({
      method: 'GET',
      url: '/subscriptions/me',
      headers: authHeader(user.token),
    });

    expect(res.statusCode).toBe(200);
  });

  it('token de conta soft-deletada (marca revoked_user no Redis) recebe 401', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);

    const { redis } = await import('../../lib/redis');
    await redis.set(`revoked_user:${user.userId}`, '1', 'EX', 900);

    const res = await app.inject({
      method: 'GET',
      url: '/subscriptions/me',
      headers: authHeader(user.token),
    });

    expect(res.statusCode).toBe(401);
  });
});
