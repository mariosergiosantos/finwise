jest.mock('../../lib/prisma', () => ({
  prisma: {
    investment: { findFirst: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
    financing: { findFirst: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn(), update: jest.fn() },
  },
}));

import { prisma } from '../../lib/prisma';
import { FinancingService } from '../financings/financing.service';
import { InvestmentService } from '../investments/investment.service';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const investments = new InvestmentService();
const financings = new FinancingService();

const investment = { id: 'i1', userId: 'u1', source: 'open_finance', amount: 1, currentValue: 2, status: 'active' };
const financing = {
  id: 'f1',
  userId: 'u1',
  source: 'open_finance',
  status: 'active',
  totalAmount: 10,
  outstandingAmount: 5,
  monthlyPayment: 1,
  installmentsTotal: 10,
  installmentsPaid: 5,
};

describe('posicoes conectadas sao somente leitura', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    db.investment.findFirst.mockResolvedValue(investment);
    db.investment.updateMany.mockResolvedValue({ count: 1 });
    db.financing.findFirst.mockResolvedValue(financing);
    db.financing.updateMany.mockResolvedValue({ count: 1 });
  });

  it('investimento: so o compartilhamento muda', async () => {
    await investments.update('i1', 'u1', { name: 'Editado', amount: 99, current_value: 99, shared_with_family: true } as never);

    expect(db.investment.updateMany.mock.calls[0][0].data).toEqual({ sharedWithFamily: true });
  });

  it('investimento manual segue editavel', async () => {
    db.investment.findFirst.mockResolvedValue({ ...investment, source: 'manual' });

    await investments.update('i1', 'u1', { name: 'Editado' } as never);

    expect(db.investment.updateMany.mock.calls[0][0].data.name).toBe('Editado');
  });

  it('investimento conectado nao e excluido', async () => {
    await expect(investments.delete('i1', 'u1')).resolves.toEqual({ readOnly: true });
    expect(db.investment.deleteMany).not.toHaveBeenCalled();
  });

  it('financiamento: so o compartilhamento muda', async () => {
    await financings.update('f1', 'u1', { name: 'Editado', outstanding_amount: 1, shared_with_family: true } as never);

    expect(db.financing.updateMany.mock.calls[0][0].data).toEqual({ sharedWithFamily: true });
  });

  it('financiamento conectado nao e excluido', async () => {
    await expect(financings.delete('f1', 'u1')).resolves.toEqual({ readOnly: true });
    expect(db.financing.deleteMany).not.toHaveBeenCalled();
  });

  it('financiamento conectado nao aceita pagamento manual de parcela', async () => {
    await expect(financings.payInstallment('f1', 'u1')).resolves.toEqual({ readOnly: true });
    expect(db.financing.update).not.toHaveBeenCalled();
  });
});
