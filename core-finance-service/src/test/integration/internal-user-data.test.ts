import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { internalServiceHeader, makeUser, seedSystemCategories } from './helpers/auth';
import { resetWiremock } from './helpers/wiremock';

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

const fromAuth = internalServiceHeader('auth-service');

/** Um usuario com dado em todas as tabelas que o servico guarda. */
async function seedUser(userId: string, tag: string, systemCategoryId: string) {
  const institution = await prisma.institution.create({ data: { userId, name: `Banco ${tag}`, sigla: 'BCO', color: '#000' } });
  const connection = await prisma.openFinanceConnection.create({
    data: { userId, itemId: `item-${tag}`, connectorId: 1, connectorName: `Banco ${tag}`, institutionId: institution.id },
  });
  const account = await prisma.account.create({ data: { userId, name: `Conta ${tag}`, type: 'checking', institutionId: institution.id, connectionId: connection.id } });
  const parent = await prisma.category.create({ data: { userId, name: `Pai ${tag}`, transactionType: 'expense' } });
  await prisma.category.create({ data: { userId, name: `Filha ${tag}`, parentId: parent.id, transactionType: 'expense' } });
  const importedFile = await prisma.importedFile.create({ data: { userId, fileName: `${tag}.csv` } });
  const bill = await prisma.creditCardBill.create({
    data: { userId, accountId: account.id, externalId: `bill-${tag}`, dueDate: new Date('2026-11-10'), totalAmount: 100 },
  });
  const recurring = await prisma.recurringTransaction.create({
    data: {
      userId, description: `Aluguel ${tag}`, amount: 1000, type: 'expense', categoryId: systemCategoryId,
      startDate: new Date('2026-11-01'), dayOfMonth: 1, nextDueDate: new Date('2026-12-01'),
    },
  });
  await prisma.transaction.create({
    data: {
      userId, description: `Compra ${tag}`, amount: 50, type: 'expense', categoryId: systemCategoryId, accountId: account.id,
      importedFileId: importedFile.id, billId: bill.id, recurringTransactionId: recurring.id,
      transactionDate: new Date('2026-11-05'), billingDate: new Date('2026-11-05'), status: 'confirmed',
    },
  });
  await prisma.budget.create({ data: { userId, categoryId: systemCategoryId, monthlyLimit: 500, month: 11, year: 2026 } });
  const goal = await prisma.goal.create({ data: { userId, name: `Meta ${tag}`, targetAmount: 1000 } });
  await prisma.goalContribution.create({ data: { userId, goalId: goal.id, amount: 100 } });
  await prisma.categorizationRule.create({ data: { userId, merchantKey: `loja ${tag}`, type: 'expense', categoryId: systemCategoryId } });
  await prisma.userCategoryVisibility.create({ data: { userId, categoryId: systemCategoryId, hidden: true } });
  const investment = await prisma.investment.create({
    data: { userId, name: `CDB ${tag}`, amount: 1000, institution: `Banco ${tag}`, institutionId: institution.id, accountId: account.id },
  });
  await prisma.financing.create({
    data: {
      userId, name: `Carro ${tag}`, totalAmount: 5000, outstandingAmount: 4000, monthlyPayment: 100, installmentsTotal: 50,
      institutionId: institution.id,
    },
  });
  await prisma.netWorthSnapshot.create({ data: { userId, month: new Date('2026-11-01'), amount: 1000, investmentId: investment.id } });
  await prisma.openFinanceWebhookEvent.create({ data: { eventId: `evt-${tag}`, event: 'item/updated', itemId: `item-${tag}`, payload: {} } });
}

async function countsFor(userId: string) {
  const where = { userId };
  return {
    accounts: await prisma.account.count({ where }),
    institutions: await prisma.institution.count({ where }),
    categories: await prisma.category.count({ where }),
    transactions: await prisma.transaction.count({ where }),
    recurring: await prisma.recurringTransaction.count({ where }),
    budgets: await prisma.budget.count({ where }),
    goals: await prisma.goal.count({ where }),
    contributions: await prisma.goalContribution.count({ where }),
    importedFiles: await prisma.importedFile.count({ where }),
    rules: await prisma.categorizationRule.count({ where }),
    visibility: await prisma.userCategoryVisibility.count({ where }),
    bills: await prisma.creditCardBill.count({ where }),
    connections: await prisma.openFinanceConnection.count({ where }),
    investments: await prisma.investment.count({ where }),
    financings: await prisma.financing.count({ where }),
    netWorthSnapshots: await prisma.netWorthSnapshot.count({ where }),
  };
}

describe('Jornada LGPD: exportar e eliminar os dados de um usuario', () => {
  it('exporta so os dados do usuario pedido, de todas as tabelas', async () => {
    const cats = await seedSystemCategories(prisma);
    const a = makeUser(app);
    const b = makeUser(app);
    await seedUser(a.userId, 'a', cats.parentId);
    await seedUser(b.userId, 'b', cats.parentId);

    const res = await app.inject({ method: 'GET', url: `/internal/users/${a.userId}/export`, headers: fromAuth });

    expect(res.statusCode).toBe(200);
    const { service, data } = res.json();
    expect(service).toBe('core-finance-service');
    expect(data.transactions).toHaveLength(1);
    expect(data.transactions[0].description).toBe('Compra a');
    expect(data.accounts.map((x: { name: string }) => x.name)).toEqual(['Conta a']);
    expect(data.categories).toHaveLength(2); // as duas custom; a de sistema nao e dele
    expect(data.goals[0].contributions).toHaveLength(1);
    expect(data.recurringTransactions).toHaveLength(1);
    expect(data.budgets).toHaveLength(1);
    expect(data.creditCardBills).toHaveLength(1);
    expect(data.openFinanceConnections).toHaveLength(1);
    expect(data.categorizationRules).toHaveLength(1);
    expect(data.investments.map((x: { name: string }) => x.name)).toEqual(['CDB a']);
    expect(data.financings.map((x: { name: string }) => x.name)).toEqual(['Carro a']);
    expect(data.netWorthSnapshots).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain('Compra b');
  });

  it('elimina tudo do usuario, preserva o de outro e pode ser repetida', async () => {
    const cats = await seedSystemCategories(prisma);
    const a = makeUser(app);
    const b = makeUser(app);
    await seedUser(a.userId, 'a', cats.parentId);
    await seedUser(b.userId, 'b', cats.parentId);
    const before = await countsFor(b.userId);

    const res = await app.inject({ method: 'DELETE', url: `/internal/users/${a.userId}`, headers: fromAuth });

    expect(res.statusCode).toBe(200);
    expect(res.json().deleted).toMatchObject({ transactions: 1, accounts: 1, goals: 1, goalContributions: 1, categories: 2, openFinanceConnections: 1, openFinanceWebhookEvents: 1, investments: 1, financings: 1 });
    expect(Object.values(await countsFor(a.userId)).every((n) => n === 0)).toBe(true);
    expect(await prisma.openFinanceWebhookEvent.count({ where: { itemId: 'item-a' } })).toBe(0);

    // O outro usuario segue intacto, inclusive o evento do item dele.
    expect(await countsFor(b.userId)).toEqual(before);
    expect(await prisma.openFinanceWebhookEvent.count({ where: { itemId: 'item-b' } })).toBe(1);
    // As categorias de sistema nao sao de ninguem.
    expect(await prisma.category.count({ where: { isSystem: true } })).toBeGreaterThan(0);

    const again = await app.inject({ method: 'DELETE', url: `/internal/users/${a.userId}`, headers: fromAuth });
    expect(again.statusCode).toBe(200);
    expect(again.json().deleted.transactions).toBe(0);
  });

  it('so o auth-service pode pedir: sem token 401, outro servico 403', async () => {
    const user = makeUser(app);

    const anonymous = await app.inject({ method: 'GET', url: `/internal/users/${user.userId}/export` });
    expect(anonymous.statusCode).toBe(401);

    const otherService = await app.inject({
      method: 'DELETE',
      url: `/internal/users/${user.userId}`,
      headers: internalServiceHeader('ai-service'),
    });
    expect(otherService.statusCode).toBe(403);
  });

  it('um usuario sem dados exporta vazio e elimina sem erro', async () => {
    const user = makeUser(app);

    const exported = await app.inject({ method: 'GET', url: `/internal/users/${user.userId}/export`, headers: fromAuth });
    expect(exported.statusCode).toBe(200);
    expect(exported.json().data.transactions).toEqual([]);

    const purged = await app.inject({ method: 'DELETE', url: `/internal/users/${user.userId}`, headers: fromAuth });
    expect(purged.statusCode).toBe(200);
  });
});
