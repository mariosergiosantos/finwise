// WEA-06: parcelas pagas acima do total e saldo devedor acima do valor total eram aceitos.
import { financingSchema, updateFinancingSchema } from './financing.schema';

const body = (overrides: Record<string, unknown> = {}) => ({
  name: 'Carro',
  type: 'vehicle',
  total_amount: 1000,
  monthly_payment: 100,
  installments_total: 10,
  start_date: '2026-01-01',
  ...overrides,
});

describe('financingSchema (create)', () => {
  it('aceita parcelas e saldo dentro do total', () => {
    expect(financingSchema.safeParse(body({ installments_paid: 10, outstanding_amount: 1000 })).success).toBe(true);
  });

  it('recusa parcelas pagas acima do total, com mensagem em portugues', () => {
    const result = financingSchema.safeParse(body({ installments_paid: 11 }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['installments_paid'],
      message: 'As parcelas pagas nao podem passar do total de parcelas.',
    });
  });

  it('recusa saldo devedor acima do valor total', () => {
    const result = financingSchema.safeParse(body({ outstanding_amount: 1000.01 }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['outstanding_amount'],
      message: 'O saldo devedor nao pode passar do valor total.',
    });
  });
});

describe('updateFinancingSchema', () => {
  it('recusa quando os dois lados vem no corpo e nao batem', () => {
    expect(updateFinancingSchema.safeParse({ installments_total: 5, installments_paid: 6 }).success).toBe(false);
    expect(updateFinancingSchema.safeParse({ total_amount: 100, outstanding_amount: 200 }).success).toBe(false);
  });

  it('so um lado no corpo passa (o service confere com o que esta gravado)', () => {
    expect(updateFinancingSchema.safeParse({ installments_paid: 6 }).success).toBe(true);
    expect(updateFinancingSchema.safeParse({ outstanding_amount: 200 }).success).toBe(true);
  });
});
