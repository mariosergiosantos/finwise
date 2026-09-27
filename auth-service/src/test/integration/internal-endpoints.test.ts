import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { internalServiceHeader, registerUser } from './helpers/auth';

let app: FastifyInstance;
let prisma: PrismaClient;

const serviceHeader = internalServiceHeader('core-finance-service');
// by-email so e chamado, na producao, por billing-service e admin-service.
const byEmailServiceHeader = internalServiceHeader('billing-service');

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

describe('Jornada: endpoints internos com service token', () => {
  it('busca usuário por e-mail com token de serviço válido', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'GET',
      url: `/internal/users/by-email?email=${encodeURIComponent(user.email)}`,
      headers: byEmailServiceHeader,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: user.userId, email: user.email });
  });

  it('rejeita sem token de serviço (401)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'GET',
      url: `/internal/users/by-email?email=${encodeURIComponent(user.email)}`,
    });
    expect(res.statusCode).toBe(401);
  });

  it('busca usuário por id e seus consentimentos', async () => {
    const user = await registerUser(app);

    const byId = await app.inject({ method: 'GET', url: `/internal/users/${user.userId}`, headers: serviceHeader });
    expect(byId.statusCode).toBe(200);
    expect(byId.json()).toMatchObject({ id: user.userId });

    const consent = await app.inject({ method: 'GET', url: `/internal/users/${user.userId}/consent`, headers: serviceHeader });
    expect(consent.statusCode).toBe(200);
    expect(consent.json()).toMatchObject({ userId: user.userId });
    expect(consent.json()).toHaveProperty('consents');
  });
});
