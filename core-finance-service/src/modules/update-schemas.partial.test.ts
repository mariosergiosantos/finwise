// Regressao TX-01 (auditoria QA 2026-11-21): no Zod 4, `.partial()` mantem o `.default()` dos campos,
// entao um PUT parcial (so o nome) voltava tipo e status para o padrao do create. O update nunca pode
// inventar valor para o que nao veio no corpo.
import { createAccountSchema, updateAccountSchema } from './accounts/account.schema';
import { financingSchema, updateFinancingSchema } from './financings/financing.schema';
import { createGoalSchema, updateGoalSchema } from './goals/goal.schema';
import { investmentSchema, updateInvestmentSchema } from './investments/investment.schema';
import { transactionSchema, updateTransactionSchema } from './transactions/transaction.schema';

const UUID = '11111111-1111-4111-8111-111111111111';

describe('schemas de update nao injetam defaults (PUT parcial)', () => {
  it('conta: so o nome nao traz type nem sharedWithFamily', () => {
    const parsed = updateAccountSchema.parse({ name: 'x' });
    expect(parsed).toEqual({ name: 'x' });
    expect('type' in parsed).toBe(false);
  });

  it('transacao: so a descricao nao traz status', () => {
    const parsed = updateTransactionSchema.parse({ description: 'x' });
    expect(parsed).toEqual({ description: 'x' });
  });

  it('meta: so o nome nao traz type', () => {
    expect(updateGoalSchema.parse({ name: 'x' })).toEqual({ name: 'x' });
  });

  it('financiamento: so a descricao nao traz status nem installments_paid', () => {
    expect(updateFinancingSchema.parse({ description: 'x' })).toEqual({ description: 'x' });
  });

  it('investimento: so a descricao nao traz type nem status', () => {
    expect(updateInvestmentSchema.parse({ description: 'x' })).toEqual({ description: 'x' });
  });

  it('o update ainda aceita trocar os campos quando eles vem', () => {
    expect(updateAccountSchema.parse({ type: 'credit_card' }).type).toBe('credit_card');
    expect(updateTransactionSchema.parse({ status: 'pending' }).status).toBe('pending');
    expect(updateGoalSchema.parse({ type: 'debt_payoff' }).type).toBe('debt_payoff');
    expect(updateFinancingSchema.parse({ status: 'paid_off', installments_paid: 3 })).toEqual({ status: 'paid_off', installments_paid: 3 });
    expect(updateInvestmentSchema.parse({ type: 'crypto', status: 'redeemed' })).toEqual({ type: 'crypto', status: 'redeemed' });
  });

  it('o update recusa valor fora do dominio', () => {
    expect(() => updateAccountSchema.parse({ type: 'banco' })).toThrow();
    expect(() => updateTransactionSchema.parse({ status: 'feito' })).toThrow();
    expect(() => updateGoalSchema.parse({ type: 'sonho' })).toThrow();
    expect(() => updateFinancingSchema.parse({ status: 'quitado' })).toThrow();
    expect(() => updateInvestmentSchema.parse({ type: 'acoes' })).toThrow();
  });
});

describe('schemas de create seguem com os defaults', () => {
  it('conta sem tipo nasce other e nao compartilhada', () => {
    const parsed = createAccountSchema.parse({ name: 'x', institutionId: UUID });
    expect(parsed).toMatchObject({ type: 'other', sharedWithFamily: false });
  });

  it('transacao sem status nasce confirmada', () => {
    const parsed = transactionSchema.parse({
      description: 'x', amount: 10, type: 'expense', categoryId: UUID, transactionDate: '2026-11-21',
    });
    expect(parsed.status).toBe('confirmed');
  });

  it('meta sem tipo nasce savings', () => {
    expect(createGoalSchema.parse({ name: 'x', targetAmount: 100 }).type).toBe('savings');
  });

  it('financiamento sem status nasce ativo com 0 parcelas pagas', () => {
    const parsed = financingSchema.parse({
      name: 'x', type: 'vehicle', total_amount: 1000, monthly_payment: 100, installments_total: 10, start_date: '2026-01-01',
    });
    expect(parsed).toMatchObject({ status: 'active', installments_paid: 0 });
  });

  it('investimento sem tipo e status nasce renda fixa ativo', () => {
    expect(investmentSchema.parse({ name: 'x', amount: 100 })).toMatchObject({ type: 'fixed_income', status: 'active' });
  });
});
