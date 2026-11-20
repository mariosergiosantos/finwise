import { adjustBalanceSchema, createAccountSchema, updateAccountSchema } from './account.schema';


describe('createAccountSchema.openingBalance', () => {
  const base = { name: 'Conta', institutionId: '33333333-3333-4333-8333-333333333333' };

  it('e opcional', () => {
    expect(createAccountSchema.parse(base).openingBalance).toBeUndefined();
  });

  it('aceita valor positivo, zero e negativo', () => {
    expect(createAccountSchema.parse({ ...base, openingBalance: 1500.5 }).openingBalance).toBe(1500.5);
    expect(createAccountSchema.parse({ ...base, openingBalance: 0 }).openingBalance).toBe(0);
    expect(createAccountSchema.parse({ ...base, openingBalance: -50 }).openingBalance).toBe(-50);
  });

  it('recusa texto e valores nao finitos', () => {
    expect(() => createAccountSchema.parse({ ...base, openingBalance: '100' })).toThrow();
    expect(() => createAccountSchema.parse({ ...base, openingBalance: Infinity })).toThrow();
  });

  it('o update ignora o campo: saldo depois de criada so muda pelo ajuste', () => {
    expect('openingBalance' in updateAccountSchema.parse({ name: 'x', openingBalance: 100 })).toBe(false);
  });
});

describe('adjustBalanceSchema', () => {
  it('exige o saldo e aceita uma data AAAA-MM-DD opcional', () => {
    expect(adjustBalanceSchema.parse({ balance: 10 })).toEqual({ balance: 10 });
    expect(adjustBalanceSchema.parse({ balance: -3.5, date: '2026-11-20' })).toEqual({ balance: -3.5, date: '2026-11-20' });
    expect(() => adjustBalanceSchema.parse({})).toThrow();
    expect(() => adjustBalanceSchema.parse({ balance: 10, date: '20/11/2026' })).toThrow();
    expect(() => adjustBalanceSchema.parse({ balance: NaN })).toThrow();
  });
});
