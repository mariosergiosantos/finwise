import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { bearerHeader } from './helpers/auth';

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

describe('Jornada: revogacao de token apos soft-delete (achado 7)', () => {
  it('conta ativa (sem marca de revogacao) segue acessando normalmente', async () => {
    const userId = randomUUID();

    const res = await app.inject({
      method: 'GET',
      url: '/ai-insights/',
      headers: bearerHeader(app, userId),
    });

    expect(res.statusCode).toBe(200);
  });

  it('token de conta soft-deletada (marca revoked_user no Redis) recebe 401', async () => {
    const userId = randomUUID();

    const { redis } = await import('../../lib/redis');
    await redis.set(`revoked_user:${userId}`, '1', 'EX', 900);

    const res = await app.inject({
      method: 'GET',
      url: '/ai-insights/',
      headers: bearerHeader(app, userId),
    });

    expect(res.statusCode).toBe(401);
  });
});
