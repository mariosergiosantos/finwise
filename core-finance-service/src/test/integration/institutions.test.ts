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

describe('Jornada: instituicoes com contas filhas', () => {
  it('cria instituicao, cria conta e cartao dentro dela e lista com a instituicao embutida', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    const institution = await app.inject({
      method: 'POST',
      url: '/institutions',
      headers: authHeader(user.token),
      payload: { name: 'Nubank', sigla: 'nu', color: '#8B5CF6' },
    });
    expect(institution.statusCode).toBe(201);
    expect(institution.json()).toMatchObject({ name: 'Nubank', sigla: 'NU' });
    const institutionId = institution.json().id;

    for (const payload of [
      { name: 'Conta', type: 'checking' },
      { name: 'Cartao Roxo', type: 'credit_card' },
    ]) {
      const res = await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: authHeader(user.token),
        payload: { ...payload, institutionId },
      });
      expect(res.statusCode).toBe(201);
    }

    const list = await app.inject({ method: 'GET', url: '/accounts', headers: authHeader(user.token) });
    expect(list.json()).toHaveLength(2);
    expect(list.json()[0]).toMatchObject({ institutionId, institutionName: 'Nubank', institution: { name: 'Nubank', sigla: 'NU' } });
  });

  it('retorna 409 ao duplicar o nome e 400 ao vincular conta a instituicao de outro usuario', async () => {
    const owner = makeUser(app);
    const other = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, other.userId, proFeatures());
    const foreign = await prisma.institution.create({
      data: { userId: owner.userId, name: 'Itau', sigla: 'ITA', color: '#f90' },
    });

    const duplicate = await app.inject({
      method: 'POST',
      url: '/institutions',
      headers: authHeader(owner.token),
      payload: { name: 'Itau', sigla: 'ITA', color: '#f90' },
    });
    expect(duplicate.statusCode).toBe(409);

    const hijack = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: authHeader(other.token),
      payload: { name: 'Conta', institutionId: foreign.id },
    });
    expect(hijack.statusCode).toBe(400);
  });

  it('atualiza, bloqueia exclusao com contas (409) e exclui quando vazia', async () => {
    const user = makeUser(app);
    const institution = await prisma.institution.create({
      data: { userId: user.userId, name: 'Inter', sigla: 'INT', color: '#f60' },
    });
    const account = await prisma.account.create({
      data: { userId: user.userId, name: 'Conta', institutionId: institution.id },
    });

    const update = await app.inject({
      method: 'PUT',
      url: `/institutions/${institution.id}`,
      headers: authHeader(user.token),
      payload: { name: 'Banco Inter' },
    });
    expect(update.statusCode).toBe(200);
    expect(update.json()).toMatchObject({ name: 'Banco Inter' });

    const blocked = await app.inject({
      method: 'DELETE',
      url: `/institutions/${institution.id}`,
      headers: authHeader(user.token),
    });
    expect(blocked.statusCode).toBe(409);

    await prisma.account.delete({ where: { id: account.id } });
    const removed = await app.inject({
      method: 'DELETE',
      url: `/institutions/${institution.id}`,
      headers: authHeader(user.token),
    });
    expect(removed.statusCode).toBe(204);
  });

  it('renomear atualiza o texto institution das posições do dono e não toca nas de outro usuário', async () => {
    const owner = makeUser(app);
    const other = makeUser(app);
    const institution = await prisma.institution.create({
      data: { userId: owner.userId, name: 'Inter', sigla: 'INT', color: '#f60' },
    });
    const otherInstitution = await prisma.institution.create({
      data: { userId: other.userId, name: 'Inter', sigla: 'INT', color: '#f60' },
    });
    const loan = { totalAmount: 1000, outstandingAmount: 800, monthlyPayment: 100, installmentsTotal: 10 };
    await prisma.investment.createMany({
      data: [
        { userId: owner.userId, name: 'CDB', amount: 100, institution: 'Inter', institutionId: institution.id },
        { userId: other.userId, name: 'CDB do outro', amount: 100, institution: 'Inter', institutionId: otherInstitution.id },
        { userId: owner.userId, name: 'Sem instituição', amount: 100, institution: 'Texto livre' },
      ],
    });
    await prisma.financing.create({
      data: { userId: owner.userId, name: 'Carro', institution: 'Inter', institutionId: institution.id, ...loan },
    });

    const res = await app.inject({
      method: 'PUT',
      url: `/institutions/${institution.id}`,
      headers: authHeader(owner.token),
      payload: { name: 'Banco Inter' },
    });
    expect(res.statusCode).toBe(200);

    const byName = async (name: string) => (await prisma.investment.findFirstOrThrow({ where: { name } })).institution;
    expect(await byName('CDB')).toBe('Banco Inter');
    expect((await prisma.financing.findFirstOrThrow({ where: { name: 'Carro' } })).institution).toBe('Banco Inter');
    expect(await byName('CDB do outro')).toBe('Inter');
    expect(await byName('Sem instituição')).toBe('Texto livre');
  });

  it('retorna 404 para instituicao de outro usuario e 401 sem token', async () => {
    const owner = makeUser(app);
    const intruder = makeUser(app);
    const institution = await prisma.institution.create({
      data: { userId: owner.userId, name: 'Bradesco', sigla: 'BRA', color: '#c00' },
    });

    const update = await app.inject({
      method: 'PUT',
      url: `/institutions/${institution.id}`,
      headers: authHeader(intruder.token),
      payload: { name: 'Hack' },
    });
    expect(update.statusCode).toBe(404);

    const remove = await app.inject({
      method: 'DELETE',
      url: `/institutions/${institution.id}`,
      headers: authHeader(intruder.token),
    });
    expect(remove.statusCode).toBe(404);

    const anonymous = await app.inject({ method: 'GET', url: '/institutions' });
    expect(anonymous.statusCode).toBe(401);
  });
});
