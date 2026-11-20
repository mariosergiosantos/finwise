import { createAccountSchema, updateAccountSchema } from './account.schema';

const INSTITUTION_ID = '33333333-3333-4333-8333-333333333333';
const base = { name: 'Nubank', type: 'credit_card', institutionId: INSTITUTION_ID };

describe('ciclo do cartão no schema da conta', () => {
  it('aceita dia de fechamento, de vencimento e limite', () => {
    const parsed = createAccountSchema.parse({ ...base, closingDay: 10, dueDay: 17, creditLimit: 5000 });

    expect(parsed).toMatchObject({ closingDay: 10, dueDay: 17, creditLimit: 5000 });
  });

  it.each([0, 32, 1.5, -1])('recusa dia %s (1 a 31, inteiro)', (day) => {
    expect(createAccountSchema.safeParse({ ...base, closingDay: day, dueDay: 10 }).success).toBe(false);
    expect(createAccountSchema.safeParse({ ...base, closingDay: 10, dueDay: day }).success).toBe(false);
  });

  it('recusa limite negativo', () => {
    expect(createAccountSchema.safeParse({ ...base, creditLimit: -1 }).success).toBe(false);
  });

  it('fechamento e vencimento vêm juntos: um sem o outro não define o ciclo', () => {
    expect(createAccountSchema.safeParse({ ...base, closingDay: 10 }).success).toBe(false);
    expect(createAccountSchema.safeParse({ ...base, dueDay: 10 }).success).toBe(false);
  });

  it('no update aceita null para limpar o ciclo', () => {
    expect(updateAccountSchema.parse({ closingDay: null, dueDay: null, creditLimit: null })).toMatchObject({
      closingDay: null,
      dueDay: null,
      creditLimit: null,
    });
  });
});
