import { COUNTED_IN_TOTALS, resolveAccountBalance } from './account-balance';

describe('resolveAccountBalance', () => {
  it('conta manual soma saldo inicial e transacoes', () => {
    expect(resolveAccountBalance({ initialBalance: 100, providerBalance: null, type: 'checking' }, 50)).toBe(150);
  });

  it('conta conectada usa o saldo do banco e ignora as transacoes', () => {
    expect(resolveAccountBalance({ initialBalance: 0, providerBalance: 1200.5, type: 'checking' }, -999)).toBe(1200.5);
  });

  it('cartao conectado entra negativo, pois o valor e o limite utilizado', () => {
    expect(resolveAccountBalance({ initialBalance: 0, providerBalance: 300, type: 'credit_card' }, 0)).toBe(-300);
  });

  it('cartao conectado continua negativo se o provedor ja enviar com sinal', () => {
    expect(resolveAccountBalance({ initialBalance: 0, providerBalance: -503.1, type: 'credit_card' }, 0)).toBe(-503.1);
  });

  it('aceita Decimal do Prisma', () => {
    const decimal = { toString: () => '10.5' };
    expect(resolveAccountBalance({ initialBalance: decimal, providerBalance: decimal, type: 'savings' }, 0)).toBe(10.5);
  });

  it('saldo zero do banco e um saldo valido, nao ausencia', () => {
    expect(resolveAccountBalance({ initialBalance: 100, providerBalance: 0, type: 'checking' }, 50)).toBe(0);
  });
});

describe('COUNTED_IN_TOTALS', () => {
  it('filtra movimentos entre contas proprias', () => {
    expect(COUNTED_IN_TOTALS).toEqual({ excludedFromTotals: false });
  });
});
