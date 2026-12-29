jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findFirst: jest.fn() },
    creditCardBill: { findMany: jest.fn(), groupBy: jest.fn() },
    transaction: { findMany: jest.fn() },
  },
}));

import { prisma } from '../../lib/prisma';
import { OpenFinanceCardsService } from './open-finance.cards.service';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const service = new OpenFinanceCardsService(() => new Date('2026-11-06T12:00:00.000Z'));

const installment = (overrides = {}) => ({
  description: 'Loja X',
  amount: 100,
  installmentNumber: 2,
  installmentsTotal: 4,
  billingDate: new Date('2026-11-01T00:00:00.000Z'),
  accountId: 'acc-1',
  ...overrides,
});

describe('OpenFinanceCardsService', () => {
  beforeEach(() => jest.resetAllMocks());

  describe('listBills', () => {
    it('nao expoe faturas de conta de outro usuario', async () => {
      db.account.findFirst.mockResolvedValue(null);

      await expect(service.listBills('user-1', 'acc-1')).resolves.toEqual({ notFound: true });
      expect(db.creditCardBill.findMany).not.toHaveBeenCalled();
    });

    it('lista as faturas mais recentes com valores numericos', async () => {
      db.account.findFirst.mockResolvedValue({ id: 'acc-1' });
      db.creditCardBill.findMany.mockResolvedValue([
        { id: 'b1', dueDate: new Date('2026-11-15'), totalAmount: '100.50', minimumPayment: null, financeCharges: [] },
      ]);

      const result = await service.listBills('user-1', 'acc-1');

      expect(result).toEqual([
        { id: 'b1', dueDate: new Date('2026-11-15'), totalAmount: 100.5, minimumPayment: null, financeCharges: [] },
      ]);
      expect(db.creditCardBill.findMany.mock.calls[0][0]).toMatchObject({
        where: { userId: 'user-1', accountId: 'acc-1' },
        orderBy: { dueDate: 'desc' },
      });
    });

    it('converte pagamento minimo informado', async () => {
      db.account.findFirst.mockResolvedValue({ id: 'acc-1' });
      db.creditCardBill.findMany.mockResolvedValue([
        { id: 'b1', dueDate: new Date(), totalAmount: '100', minimumPayment: '15.5', financeCharges: null },
      ]);

      const [bill] = (await service.listBills('user-1', 'acc-1')) as Array<{ minimumPayment: number }>;

      expect(bill.minimumPayment).toBe(15.5);
    });
  });

  describe('getCommitments', () => {
    beforeEach(() => db.creditCardBill.groupBy.mockResolvedValue([]));

    it('comeca depois da fatura em aberto de cada cartao, sem contar o mes dela duas vezes', async () => {
      // Ultima fatura fechada venceu em novembro: a aberta e a de dezembro, que ja entra na estimativa dela.
      db.creditCardBill.groupBy.mockResolvedValue([
        { accountId: 'acc-1', _max: { dueDate: new Date('2026-11-03T00:00:00.000Z') } },
      ]);
      db.transaction.findMany.mockResolvedValue([
        installment({ installmentNumber: 3, billingDate: new Date('2026-12-01T00:00:00.000Z') }),
        installment({ installmentNumber: 4, billingDate: new Date('2027-01-01T00:00:00.000Z') }),
      ]);

      await expect(service.getCommitments('user-1')).resolves.toEqual({
        total: 100,
        months: [{ month: '2027-01', amount: 100 }],
      });
    });

    it('parcela movida à mão conta no mês escolhido, sem deslocar a projeção das que faltam', async () => {
      db.transaction.findMany.mockResolvedValue([
        installment({
          installmentNumber: 3,
          billingDate: new Date('2026-12-01T00:00:00.000Z'),
          billingMonth: new Date('2027-03-01T00:00:00.000Z'),
          billingMonthLockedAt: new Date(),
        }),
      ]);

      await expect(service.getCommitments('user-1')).resolves.toEqual({
        total: 200,
        months: [{ month: '2027-01', amount: 100 }, { month: '2027-03', amount: 100 }],
      });
    });

    it('usa o corte de cada cartao, nao o de outro', async () => {
      db.creditCardBill.groupBy.mockResolvedValue([
        { accountId: 'acc-1', _max: { dueDate: new Date('2026-11-03T00:00:00.000Z') } },
        { accountId: 'acc-2', _max: { dueDate: new Date('2026-12-01T00:00:00.000Z') } },
      ]);
      db.transaction.findMany.mockResolvedValue([
        installment({ installmentNumber: 3, billingDate: new Date('2026-12-01T00:00:00.000Z') }),
        installment({ accountId: 'acc-2', description: 'Loja Y', amount: 50, installmentNumber: 3, billingDate: new Date('2026-12-01T00:00:00.000Z') }),
        installment({ accountId: 'acc-2', description: 'Loja Y', amount: 50, installmentNumber: 4, billingDate: new Date('2027-01-01T00:00:00.000Z') }),
      ]);

      // acc-1 (fatura aberta em dez) conta de jan em diante (projeta a 4/4); acc-2 (aberta em jan) so de fev em diante.
      await expect(service.getCommitments('user-1')).resolves.toEqual({
        total: 100,
        months: [{ month: '2027-01', amount: 100 }],
      });
    });

    it('nunca conta meses ja passados, mesmo com a ultima fatura fechada antiga', async () => {
      db.creditCardBill.groupBy.mockResolvedValue([
        { accountId: 'acc-1', _max: { dueDate: new Date('2026-05-03T00:00:00.000Z') } },
      ]);
      db.transaction.findMany.mockResolvedValue([
        installment({ installmentNumber: 1, installmentsTotal: 12, billingDate: new Date('2026-08-01T00:00:00.000Z') }),
      ]);

      const { months } = await service.getCommitments('user-1');

      expect(months[0].month).toBe('2026-12');
    });

    it('nao projeta quando o banco nao informa o numero da parcela (ex.: anuidade)', async () => {
      db.transaction.findMany.mockResolvedValue([
        installment({ description: 'ANUIDADE DIFERENCIADA', installmentNumber: null, installmentsTotal: 12, billingDate: new Date('2025-11-01T00:00:00.000Z') }),
      ]);

      await expect(service.getCommitments('user-1')).resolves.toEqual({ total: 0, months: [] });
    });

    it('projeta as parcelas restantes a partir da mais recente', async () => {
      db.transaction.findMany.mockResolvedValue([installment()]);

      await expect(service.getCommitments('user-1')).resolves.toEqual({
        total: 200,
        months: [
          { month: '2026-12', amount: 100 },
          { month: '2027-01', amount: 100 },
        ],
      });
    });

    it('nao conta a mesma compra duas vezes quando varias parcelas ja chegaram', async () => {
      db.transaction.findMany.mockResolvedValue([
        installment({ installmentNumber: 1, billingDate: new Date('2026-10-01T00:00:00.000Z') }),
        installment({ installmentNumber: 2 }),
      ]);

      await expect(service.getCommitments('user-1')).resolves.toMatchObject({ total: 200 });
    });

    it('usa parcelas futuras ja informadas pelo banco, sem projetar por cima', async () => {
      db.transaction.findMany.mockResolvedValue([
        installment({ installmentNumber: 3, billingDate: new Date('2026-12-01T00:00:00.000Z') }),
        installment({ installmentNumber: 4, billingDate: new Date('2027-01-01T00:00:00.000Z') }),
      ]);

      await expect(service.getCommitments('user-1')).resolves.toEqual({
        total: 200,
        months: [
          { month: '2026-12', amount: 100 },
          { month: '2027-01', amount: 100 },
        ],
      });
    });

    it('separa compras diferentes', async () => {
      db.transaction.findMany.mockResolvedValue([
        installment({ installmentNumber: 3 }),
        installment({ description: 'Loja Y', amount: 50, installmentNumber: 3 }),
      ]);

      await expect(service.getCommitments('user-1')).resolves.toEqual({
        total: 150,
        months: [{ month: '2026-12', amount: 150 }],
      });
    });

    it('ignora compra na ultima parcela', async () => {
      db.transaction.findMany.mockResolvedValue([installment({ installmentNumber: 4 })]);

      await expect(service.getCommitments('user-1')).resolves.toEqual({ total: 0, months: [] });
    });

    it('filtra pelo usuario e por parcelas de origem conectada', async () => {
      db.transaction.findMany.mockResolvedValue([]);

      await service.getCommitments('user-1');

      expect(db.transaction.findMany.mock.calls[0][0].where).toMatchObject({
        userId: 'user-1',
        source: 'open_finance',
        installmentsTotal: { gt: 1 },
      });
    });
  });
});
