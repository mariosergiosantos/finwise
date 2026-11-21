import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, makeUser, seedSystemCategories } from './helpers/auth';
import { freeFeatures, proFeatures, resetWiremock, stubBillingFeatures } from './helpers/wiremock';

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

describe('Jornada: historico de importacoes', () => {
  it('registra, lista e exclui importacao', async () => {
    const user = makeUser(app);

    const created = await app.inject({
      method: 'POST',
      url: '/imported-files',
      headers: authHeader(user.token),
      payload: { fileName: 'fatura-maio.pdf', bank: 'Nubank', totalAmount: 1234.56, transactionsCount: 12 },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id;
    expect(created.json()).toMatchObject({ fileName: 'fatura-maio.pdf', totalAmount: 1234.56, status: 'completed' });

    const list = await app.inject({
      method: 'GET',
      url: '/imported-files',
      headers: authHeader(user.token),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(1);

    const del = await app.inject({
      method: 'DELETE',
      url: `/imported-files/${id}`,
      headers: authHeader(user.token),
    });
    expect(del.statusCode).toBe(204);
    expect(await prisma.importedFile.count({ where: { id } })).toBe(0);
  });

  it('exclui importacao em cascata com suas transacoes vinculadas', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);

    const file = await prisma.importedFile.create({
      data: { userId: user.userId, fileName: 'x.csv', status: 'completed', totalAmount: 0 },
    });
    await prisma.transaction.create({
      data: {
        userId: user.userId,
        description: 'da importacao',
        amount: 9,
        type: 'expense',
        categoryId: cats.parentId,
        transactionDate: new Date('2026-05-01'),
        billingDate: new Date('2026-05-01'),
        status: 'confirmed',
        importedFileId: file.id,
      },
    });

    const del = await app.inject({
      method: 'DELETE',
      url: `/imported-files/${file.id}`,
      headers: authHeader(user.token),
    });
    expect(del.statusCode).toBe(204);
    expect(await prisma.transaction.count({ where: { importedFileId: file.id } })).toBe(0);
  });

  it('retorna 404 ao excluir importacao de outro usuario', async () => {
    const owner = makeUser(app);
    const intruder = makeUser(app);
    const file = await prisma.importedFile.create({
      data: { userId: owner.userId, fileName: 'y.csv', status: 'completed', totalAmount: 0 },
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/imported-files/${file.id}`,
      headers: authHeader(intruder.token),
    });
    expect(res.statusCode).toBe(404);
  });

  it('exige autenticacao (401 sem token)', async () => {
    const res = await app.inject({ method: 'GET', url: '/imported-files' });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada: importacao atomica (arquivo + transacoes no mesmo POST)', () => {
  const item = (cats: { parentId: string; subId: string }, date: string) => ({
    description: 'Item', amount: 10, type: 'expense', categoryId: cats.parentId, subCategoryId: cats.subId,
    transactionDate: date, billingDate: date, status: 'confirmed',
  });
  const importedFile = { fileName: 'fatura.pdf', fileType: 'pdf', bank: 'Conta', totalAmount: 20, referenceMonth: 5, referenceYear: 2026 };

  it('cria o registro do arquivo e as transacoes juntos e devolve o id', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    const res = await app.inject({
      method: 'POST',
      url: '/transactions/bulk',
      headers: authHeader(user.token),
      payload: { importedFile, transactions: [item(cats, '2026-05-10'), item(cats, '2026-05-11')] },
    });

    expect(res.statusCode).toBe(201);
    const { count, importedFileId } = res.json();
    expect(count).toBe(2);
    const file = await prisma.importedFile.findUniqueOrThrow({ where: { id: importedFileId } });
    expect(file).toMatchObject({ userId: user.userId, fileName: 'fatura.pdf', transactionsCount: 2, status: 'completed' });
    expect(await prisma.transaction.count({ where: { importedFileId } })).toBe(2);
  });

  it('lote recusado pela cota do plano nao deixa registro no historico', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ transactions: 1 }), 'FREE');

    const res = await app.inject({
      method: 'POST',
      url: '/transactions/bulk',
      headers: authHeader(user.token),
      payload: { importedFile, transactions: [item(cats, '2026-05-10'), item(cats, '2026-05-11')] },
    });

    expect(res.statusCode).toBe(402);
    expect(await prisma.importedFile.count({ where: { userId: user.userId } })).toBe(0);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
  });

  it('o fluxo antigo (importedFileId de um arquivo ja criado) continua funcionando', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const file = await prisma.importedFile.create({ data: { userId: user.userId, fileName: 'a.csv', status: 'completed', totalAmount: 0 } });

    const res = await app.inject({
      method: 'POST',
      url: '/transactions/bulk',
      headers: authHeader(user.token),
      payload: { importedFileId: file.id, transactions: [item(cats, '2026-05-10')] },
    });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ count: 1 });
  });
});
