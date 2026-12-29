import type { FastifyInstance } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import { resetIntegrationDatabase, startIntegrationRuntime, stopIntegrationRuntime, WIREMOCK_URL } from './helpers/runtime';
import { authHeader, makeUser } from './helpers/auth';
import { proFeatures, resetWiremock, stubBillingFamily, stubBillingFeatures } from './helpers/wiremock';
import type { RefundService } from '../../modules/refunds/refund.service';

let app: FastifyInstance;
let prisma: PrismaClient;
let refunds: RefundService;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
  // Depois do runtime (que faz jest.resetModules): um import no topo carregaria um segundo Prisma Client.
  ({ refundService: refunds } = await import('../../modules/refunds/refund.service'));
});
afterAll(async () => { await stopIntegrationRuntime(); });
beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
  await resetWiremock(WIREMOCK_URL);
});

async function seed(sharedWithFamily = false) {
  const user = makeUser(app);
  await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures(), 'FAMILY');
  const card = await prisma.account.create({ data: { userId: user.userId, name: 'Cartão', type: 'credit_card', sharedWithFamily } });
  const bank = await prisma.account.create({ data: { userId: user.userId, name: 'Banco', type: 'checking', sharedWithFamily } });
  const add = (accountId: string, type: 'expense' | 'income', amount: number, date: string, description: string, over: Partial<Prisma.TransactionUncheckedCreateInput> = {}) =>
    prisma.transaction.create({
      data: { userId: user.userId, accountId, type, amount, description, status: 'confirmed', transactionDate: new Date(`${date}T12:00:00Z`), billingDate: new Date(date), ...over },
    });
  const http = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    app.inject({ method, url, payload, headers: authHeader(user.token) });
  const offset = async (id: string) => Number((await prisma.transaction.findUniqueOrThrow({ where: { id } })).offsetAmount);
  const totals = async () => {
    const { totalExpenses, totalIncome } = (await http('GET', '/transactions/summary?year=2026&month=11')).json();
    return { totalExpenses, totalIncome };
  };
  return { user, card, bank, add, http, offset, totals };
}

describe('Jornada: estorno e devolução de Pix', () => {
  it('vincula sozinho os três casos e os totais ficam líquidos; o saldo não muda', async () => {
    const { user, card, bank, add, totals, http } = await seed();
    await add(card.id, 'expense', 100, '2026-11-02', 'LOJA AZUL');
    await add(card.id, 'income', 100, '2026-11-09', 'ESTORNO LOJA AZUL');
    await add(bank.id, 'expense', 50, '2026-11-03', 'PIX ENVIADO - DES MARIA SOUZA');
    await add(bank.id, 'income', 50, '2026-11-04', 'PIX DEVOLVIDO MARIA SOUZA');
    await add(bank.id, 'income', 30, '2026-11-05', 'PIX RECEBIDO - REM JOAO LIMA');
    await add(bank.id, 'expense', 30, '2026-11-05', 'PIX DEVOLVIDO JOAO LIMA');
    await add(bank.id, 'expense', 7, '2026-11-06', 'PADARIA');
    const balances = async () =>
      (await http('GET', '/accounts/summary')).json().accounts.map((a: { id: string; balance: number }) => [a.id, a.balance]).sort();
    const before = await balances();
    expect(await totals()).toEqual({ totalExpenses: 187, totalIncome: 180 });

    expect((await refunds.detectForUser(user.userId, { apply: true })).pairs).toHaveLength(3);

    expect(await totals()).toEqual({ totalExpenses: 7, totalIncome: 0 });
    expect(await balances()).toEqual(before);
    // Rodar de novo não muda nada.
    expect((await refunds.detectForUser(user.userId, { apply: true })).pairs).toEqual([]);
    expect(await prisma.transactionRefund.count()).toBe(3);
  });

  it('manual: devolução parcial em duas parcelas, selo na lista, desfazer e não vincular de novo', async () => {
    const { user, card, bank, add, offset, totals, http } = await seed();
    const p1 = await add(card.id, 'expense', 40, '2026-11-01', 'LOJA 01/02');
    const p2 = await add(card.id, 'expense', 40, '2026-11-02', 'LOJA 02/02');
    const back = await add(bank.id, 'income', 60, '2026-11-20', 'PIX RECEBIDO');

    const candidates = (await http('GET', `/transactions/${back.id}/refund-candidates`)).json();
    expect(candidates).toMatchObject({ remaining: 60 });
    expect(candidates.candidates.map((c: { id: string }) => c.id)).toEqual([p2.id, p1.id]);
    expect((await http('POST', `/transactions/${back.id}/refund-links`, { originalIds: [p1.id, p2.id] })).statusCode).toBe(204);
    expect([await offset(p1.id), await offset(p2.id), await offset(back.id)]).toEqual([40, 20, 60]);
    expect(await totals()).toEqual({ totalExpenses: 20, totalIncome: 0 });

    const { data } = (await http('GET', '/transactions?year=2026&month=11')).json();
    expect(data.find((t: { id: string }) => t.id === back.id)).toMatchObject({ amount: 60, offsetAmount: 60 });
    expect(data.find((t: { id: string }) => t.id === p1.id).refundedBy).toEqual([expect.objectContaining({ id: back.id, amount: 40 })]);
    // Já todo abatido: não cabe outro vínculo.
    expect((await http('POST', `/transactions/${back.id}/refund-links`, { originalIds: [p2.id] })).statusCode).toBe(409);

    expect((await http('DELETE', `/transactions/${back.id}/refund-links`)).statusCode).toBe(204);
    expect([await offset(p1.id), await offset(p2.id), await offset(back.id)]).toEqual([0, 0, 0]);
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: back.id } })).refundLockedAt).not.toBeNull();
    expect((await refunds.detectForUser(user.userId, { apply: true })).pairs).toEqual([]);
  });

  describe('o outro lado volta a contar', () => {
    async function linked() {
      const ctx = await seed();
      const file = await prisma.importedFile.create({ data: { userId: ctx.user.userId, fileName: 'f.csv' } });
      const purchase = await ctx.add(ctx.card.id, 'expense', 100, '2026-11-02', 'LOJA AZUL');
      const refund = await ctx.add(ctx.card.id, 'income', 100, '2026-11-09', 'ESTORNO LOJA AZUL', { importedFileId: file.id });
      await refunds.detectForUser(ctx.user.userId, { apply: true });
      expect(await ctx.offset(purchase.id)).toBe(100);
      return { ...ctx, file, purchase, refund };
    }

    it('ao excluir o estorno', async () => {
      const { http, offset, purchase, refund } = await linked();
      expect((await http('DELETE', `/transactions/${refund.id}`)).statusCode).toBe(204);
      expect(await offset(purchase.id)).toBe(0);
    });

    it('ao excluir a compra', async () => {
      const { http, offset, purchase, refund } = await linked();
      await http('DELETE', `/transactions/${purchase.id}`);
      expect(await offset(refund.id)).toBe(0);
    });

    it('ao excluir o arquivo importado (cascata)', async () => {
      const { http, offset, purchase, file } = await linked();
      expect((await http('DELETE', `/imported-files/${file.id}`)).statusCode).toBeLessThan(300);
      expect(await offset(purchase.id)).toBe(0);
    });

    it('ao tirar um lado dos totais ou reduzir o valor abaixo do abatido', async () => {
      const first = await linked();
      expect((await first.http('PUT', `/transactions/${first.refund.id}`, { excludedFromTotals: true })).statusCode).toBe(200);
      expect(await first.offset(first.purchase.id)).toBe(0);

      const second = await linked();
      expect((await second.http('PUT', `/transactions/${second.purchase.id}`, { amount: 80 })).statusCode).toBe(200);
      expect([await second.offset(second.purchase.id), await second.offset(second.refund.id)]).toEqual([0, 0]);
    });

    it('aumentar o valor ou trocar a categoria mantém o vínculo', async () => {
      const { http, offset, purchase } = await linked();
      await http('PUT', `/transactions/${purchase.id}`, { amount: 130 });
      expect(await offset(purchase.id)).toBe(100);
    });

    it('LGPD: apagar as transações do usuário não deixa vínculo', async () => {
      const { user } = await linked();
      await prisma.transaction.deleteMany({ where: { userId: user.userId } });
      expect(await prisma.transactionRefund.count()).toBe(0);
    });
  });

  it('dois pedidos ao mesmo tempo não abatem além do valor', async () => {
    const { card, add, offset, http } = await seed();
    const [a, b] = [await add(card.id, 'expense', 100, '2026-11-01', 'LOJA A'), await add(card.id, 'expense', 100, '2026-11-01', 'LOJA B')];
    const back = await add(card.id, 'income', 100, '2026-11-09', 'CREDITO');
    const results = await Promise.all([a, b].map((o) => http('POST', `/transactions/${back.id}/refund-links`, { originalIds: [o.id] })));
    expect(results.map((r) => r.statusCode).sort()).toEqual([204, 409]);
    expect(await offset(back.id)).toBe(100);
    expect((await offset(a.id)) + (await offset(b.id))).toBe(100);
  });

  it('ninguém vincula lançamento de outra pessoa, e a visão familiar não mostra o outro lado', async () => {
    const owner = await seed(true);
    const partner = await seed();
    await stubBillingFamily(WIREMOCK_URL, [owner.user.userId, partner.user.userId]);
    const purchase = await owner.add(owner.card.id, 'expense', 100, '2026-11-02', 'LOJA AZUL');
    const refund = await owner.add(owner.card.id, 'income', 100, '2026-11-09', 'ESTORNO LOJA AZUL');
    expect((await partner.http('POST', `/transactions/${refund.id}/refund-links`, { originalIds: [purchase.id] })).statusCode).toBe(404);
    expect((await partner.http('GET', `/transactions/${refund.id}/refund-candidates`)).statusCode).toBe(404);

    await refunds.detectForUser(owner.user.userId, { apply: true });
    expect((await partner.http('DELETE', `/transactions/${refund.id}/refund-links`)).statusCode).toBe(404);
    const { data } = (await partner.http('GET', '/transactions?year=2026&month=11&scope=family')).json();
    expect(data).toHaveLength(2);
    for (const item of data) expect(item).toMatchObject({ offsetAmount: 100, refundOf: [], refundedBy: [], refundRole: item.type === 'income' ? 'refund' : 'original' });
  });

  it('devolução de Pix importada não vira transferência entre contas próprias', async () => {
    const { user, bank, add } = await seed();
    await prisma.account.create({ data: { userId: user.userId, name: 'Outro', type: 'checking', holderName: 'MARIA SOUZA' } });
    await add(bank.id, 'expense', 50, '2026-11-03', 'PIX ENVIADO - DES MARIA SOUZA');
    await add(bank.id, 'income', 50, '2026-11-04', 'PIX DEVOLVIDO MARIA SOUZA');
    const { transferDetectionService } = await import('../../modules/transfer-detection/transfer-detection.service');
    await refunds.detectForUser(user.userId, { apply: true });
    const report = await transferDetectionService.detectForUser(user.userId, { apply: true });
    expect(report).toMatchObject({ autoPairs: [], suggestedPairs: [], selfPix: [] });
  });
});
