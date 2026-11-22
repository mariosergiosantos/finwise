import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { registerUser } from './helpers/auth';
import { findNotificationRequests } from './helpers/notification-stream';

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

// O `equals` com `mode: 'insensitive'` do Prisma vira `ILIKE $1`: sem escape, `_` e `%` do e-mail
// funcionavam como curinga e `a_b@` casava com `axb@`. Os testes unitarios mockam o Prisma e nao
// pegam isso, por isso a prova e com Postgres real.
describe('Jornada: e-mails com _ e % nao casam com outras contas', () => {
  const password = 'senha-integração-123';

  it('cadastro de a_b@ nao e tratado como "ja existe" por causa de axb@', async () => {
    const stamp = Date.now();
    await registerUser(app, { email: `axb${stamp}@integration.test`, password });

    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: `a_b${stamp}@integration.test`,
        password,
        currency: 'BRL',
        termsAcceptedAt: new Date().toISOString(),
      },
    });
    // O e-mail com `_` literal e outro e-mail: o cadastro deve criar a conta.
    expect(res.statusCode).toBe(201);
  });

  it('o mesmo e-mail com _ continua sendo reconhecido como existente, sem distinguir a caixa', async () => {
    const stamp = Date.now();
    const email = `a_b${stamp}@integration.test`;
    await registerUser(app, { email, password });

    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: email.toUpperCase(), password, currency: 'BRL', termsAcceptedAt: new Date().toISOString() },
    });
    expect(res.statusCode).toBe(400);
  });

  it('login de a_b@ com a senha de axb@ nao entra na conta de axb@', async () => {
    const stamp = Date.now();
    await registerUser(app, { email: `axb${stamp}@integration.test`, password });

    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: `a_b${stamp}@integration.test`, password },
    });
    expect(res.statusCode).toBe(401);
  });

  it('login com % no e-mail nao vira curinga', async () => {
    const stamp = Date.now();
    await registerUser(app, { email: `maria${stamp}@integration.test`, password });

    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: `%${stamp}@integration.test`, password },
    });
    expect(res.statusCode).toBe(401);
  });

  it('recuperacao de senha de a_b@ nao manda codigo para a caixa de axb@', async () => {
    const stamp = Date.now();
    const other = await registerUser(app, { email: `axb${stamp}@integration.test`, password });

    await app.inject({
      method: 'POST',
      url: '/auth/forgot-password',
      payload: { email: `a_b${stamp}@integration.test` },
    });

    const codes = (await findNotificationRequests()).filter(
      (r) => r.templateKey === 'password-reset-code' && r.recipient === other.email,
    );
    expect(codes).toHaveLength(0);
  });
});
