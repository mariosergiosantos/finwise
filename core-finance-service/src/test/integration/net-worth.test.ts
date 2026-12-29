import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { resetIntegrationDatabase, startIntegrationRuntime, stopIntegrationRuntime, WIREMOCK_URL } from './helpers/runtime';
import { authHeader, makeUser } from './helpers/auth';
import { freeFeatures, proFeatures, resetWiremock, stubBillingFamily, stubBillingFeatures } from './helpers/wiremock';
import type { NetWorthService as NetWorthServiceType } from '../../modules/net-worth/net-worth.service';

let app: FastifyInstance;
let prisma: PrismaClient;
let NetWorthService: typeof NetWorthServiceType;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
  // Depois do runtime (que faz jest.resetModules): um import no topo carregaria um segundo Prisma Client.
  ({ NetWorthService } = await import('../../modules/net-worth/net-worth.service'));
});
afterAll(async () => { await stopIntegrationRuntime(); });
beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
  await resetWiremock(WIREMOCK_URL);
});

const url = '/analytics/net-worth/history';
const monthOf = (date: Date) => date.toISOString().slice(0, 7);
// Relogio fixo so na gravacao; a leitura usa o mes de verdade.
const now = new Date(Date.now() - 3 * 60 * 60 * 1000); // mes de Brasilia, como no service
const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15, 12));

async function investment(userId: string, name: string, value: number, sharedWithFamily = false) {
  return prisma.investment.create({
    data: { userId, name, amount: value, currentValue: value, institution: 'Banco', startDate: new Date('2020-01-01'), sharedWithFamily },
  });
}

describe('Jornada: evolucao do patrimonio', () => {
  it('401 sem token e 402 no plano gratuito', async () => {
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures());
    expect((await app.inject({ method: 'GET', url, headers: authHeader(user.token) })).statusCode).toBe(402);
  });

  it('regravar o mes atualiza a mesma linha, e o mes gravado aparece com total', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const cdb = await investment(user.userId, 'CDB', 1000);
    const account = await prisma.account.create({ data: { userId: user.userId, name: 'Conta', type: 'checking', initialBalance: 200 } });
    await prisma.transaction.create({
      data: { userId: user.userId, accountId: account.id, description: 'Salario', type: 'income', amount: 50, status: 'confirmed', transactionDate: lastMonth, billingDate: lastMonth },
    });

    const past = new NetWorthService(() => lastMonth);
    await past.captureCurrentMonth();
    await prisma.investment.update({ where: { id: cdb.id }, data: { currentValue: 1010.55 } });
    await past.captureCurrentMonth();
    expect(await prisma.netWorthSnapshot.count()).toBe(1);
    await prisma.investment.update({ where: { id: cdb.id }, data: { currentValue: 1100 } });

    const res = await app.inject({ method: 'GET', url, headers: authHeader(user.token) });

    expect(res.statusCode).toBe(200);
    const { months } = res.json();
    expect(months).toHaveLength(2);
    expect(months[0]).toMatchObject({ month: monthOf(lastMonth), accounts: 250, investments: 1010.55, total: 1260.55 });
    expect(months[1]).toMatchObject({ accounts: 250, investments: 1100, total: 1350, current: true });
  });

  it('item que saiu no mes perde a gravacao do mes; item excluido leva o historico', async () => {
    const user = makeUser(app);
    const sold = await investment(user.userId, 'Vendido', 500);
    const removed = await investment(user.userId, 'Engano', 300);
    const service = new NetWorthService();
    await service.captureCurrentMonth();
    expect(await prisma.netWorthSnapshot.count()).toBe(2);

    await prisma.investment.update({ where: { id: sold.id }, data: { status: 'redeemed' } });
    await prisma.investment.delete({ where: { id: removed.id } });
    await service.captureCurrentMonth();

    expect(await prisma.netWorthSnapshot.count()).toBe(0);
  });

  it('visao familiar segue o compartilhamento atual, inclusive nos meses passados', async () => {
    const owner = makeUser(app);
    const partner = makeUser(app);
    for (const user of [owner, partner]) await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures(), 'FAMILY');
    await stubBillingFamily(WIREMOCK_URL, [owner.userId, partner.userId]);
    await investment(owner.userId, 'Da dona', 100);
    await investment(partner.userId, 'Da casa', 1000, true);
    await investment(partner.userId, 'Surpresa', 7777);
    await new NetWorthService(() => lastMonth).captureCurrentMonth();

    const family = await app.inject({ method: 'GET', url: `${url}?scope=family`, headers: authHeader(owner.token) });
    const self = await app.inject({ method: 'GET', url, headers: authHeader(owner.token) });

    expect(family.json().months.map((m: { investments: number }) => m.investments)).toEqual([1100, 1100]);
    expect(self.json().months.map((m: { investments: number }) => m.investments)).toEqual([100, 100]);
  });

  it('o banco recusa linha sem item ou com dois itens', async () => {
    const user = makeUser(app);
    await expect(prisma.netWorthSnapshot.create({ data: { userId: user.userId, month: new Date('2026-01-01'), amount: 1 } })).rejects.toThrow();
    const [item, account] = [await investment(user.userId, 'CDB', 1), await prisma.account.create({ data: { userId: user.userId, name: 'Conta', type: 'checking' } })];
    await expect(
      prisma.netWorthSnapshot.create({ data: { userId: user.userId, month: new Date('2026-01-01'), amount: 1, investmentId: item.id, accountId: account.id } }),
    ).rejects.toThrow();
  });
});
