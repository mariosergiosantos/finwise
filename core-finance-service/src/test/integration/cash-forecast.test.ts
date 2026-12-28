import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { resetIntegrationDatabase, startIntegrationRuntime, stopIntegrationRuntime, WIREMOCK_URL } from './helpers/runtime';
import { authHeader, makeUser } from './helpers/auth';
import { freeFeatures, proFeatures, resetWiremock, stubBillingFamily, stubBillingFeatures } from './helpers/wiremock';

let app: FastifyInstance;
let prisma: PrismaClient;

beforeAll(async () => { ({ app, prisma } = await startIntegrationRuntime()); });
afterAll(async () => { await stopIntegrationRuntime(); });
beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
  await resetWiremock(WIREMOCK_URL);
});

const url = '/analytics/cash-forecast';
// Dia de Brasilia, como no service. O relogio e o de verdade: as datas sao relativas a hoje.
const today = new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())}T00:00:00.000Z`);
const inDays = (days: number) => new Date(today.getTime() + days * 86_400_000);
const ymd = (date: Date) => date.toISOString().slice(0, 10);

async function pro() {
  const user = makeUser(app);
  await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
  const http = (method: 'GET' | 'POST' | 'DELETE', path: string, payload?: object) =>
    app.inject({ method, url: path, headers: authHeader(user.token), ...(payload ? { payload } : {}) });
  return { ...user, http };
}

async function account(userId: string, name: string, over: Record<string, unknown> = {}) {
  return prisma.account.create({ data: { userId, name, type: 'checking', initialBalance: 1000, ...over } });
}

/** Lancamento fixo que cai uma vez no periodo, daqui a `days` dias. */
async function fixed(userId: string, accountId: string | null, description: string, amount: number, days: number) {
  const date = inDays(days);
  return prisma.recurringTransaction.create({
    data: { userId, accountId, description, amount, type: 'expense', startDate: date, dayOfMonth: date.getUTCDate(), nextDueDate: date, totalInstallments: 1 },
  });
}

describe('Jornada: previsao de caixa', () => {
  it('401 sem token e 402 no plano gratuito', async () => {
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures());
    expect((await app.inject({ method: 'GET', url, headers: authHeader(user.token) })).statusCode).toBe(402);
  });

  it('saldo, fixo e fatura do cartao manual; ignorar tira da linha certa e voltar atras devolve', async () => {
    const user = await pro();
    const bank = await account(user.userId, 'Banco');
    await account(user.userId, 'Corretora', { type: 'investment', initialBalance: 9999 });
    // Vence daqui a 10 dias e fecha daqui a 3: a compra de hoje entra nesta fatura.
    const card = await account(user.userId, 'Cartao', {
      type: 'credit_card', initialBalance: 0, dueDay: inDays(10).getUTCDate(), closingDay: inDays(3).getUTCDate(),
    });
    await prisma.transaction.create({
      data: { userId: user.userId, accountId: card.id, description: 'MERCADO', type: 'expense', amount: 300.25, status: 'confirmed', transactionDate: today, billingDate: today },
    });
    const rent = await fixed(user.userId, bank.id, 'Aluguel', 800, 5);

    const forecast = (await user.http('GET', url)).json();
    expect(forecast).toMatchObject({ startBalance: 1000, averageMonthlySpending: null, cardsWithoutCycle: [] });
    expect(forecast.days).toHaveLength(31);
    expect(forecast.items).toEqual([
      expect.objectContaining({ key: `recurring:${rent.id}`, date: ymd(inDays(5)), amount: 800, origin: 'recurring', ignored: false }),
      expect.objectContaining({ date: ymd(inDays(10)), amount: 300.25, origin: 'card_bill', partial: true }),
    ]);
    expect(forecast.days[30].certain).toBe(-100.25);
    expect(forecast.negativeOn).toEqual({ certain: ymd(inDays(10)), realistic: null });

    const itemKey = `recurring:${rent.id}`;
    expect((await user.http('POST', `${url}/ignored`, { itemKey })).statusCode).toBe(204);
    expect((await user.http('POST', `${url}/ignored`, { itemKey })).statusCode).toBe(204);
    const without = (await user.http('GET', url)).json();
    expect(without.items[0]).toMatchObject({ ignored: true });
    expect(without.days[30].certain).toBe(699.75);

    expect((await user.http('DELETE', `${url}/ignored?itemKey=${encodeURIComponent(itemKey)}`)).statusCode).toBe(204);
    expect((await user.http('GET', url)).json().days[30].certain).toBe(-100.25);
  });

  it('visao familiar: so entra o que e compartilhado, e ignorar e de cada um', async () => {
    const owner = await pro();
    const partner = await pro();
    await stubBillingFamily(WIREMOCK_URL, [owner.userId, partner.userId]);
    const shared = await account(owner.userId, 'Conjunta', { sharedWithFamily: true });
    const own = await account(owner.userId, 'Pessoal', { initialBalance: 50 });
    const rent = await fixed(owner.userId, shared.id, 'Aluguel', 100, 5);
    await fixed(owner.userId, own.id, 'Segredo', 10, 5);
    await fixed(owner.userId, null, 'Sem conta', 10, 5);

    const seen = (await partner.http('GET', `${url}?scope=family`)).json();
    expect(seen.startBalance).toBe(1000);
    expect(seen.items.map((item: { description: string }) => item.description)).toEqual(['Aluguel']);

    await partner.http('POST', `${url}/ignored`, { itemKey: `recurring:${rent.id}` });
    const mine = (await owner.http('GET', url)).json();
    expect(mine.startBalance).toBe(1050);
    expect(mine.items.every((item: { ignored: boolean }) => !item.ignored)).toBe(true);
    expect(mine.items).toHaveLength(3);
  });
});
