import { importDuplicatesSchema } from './transaction.schema';

const line = (overrides: Record<string, unknown> = {}) => ({
  description: 'Padaria',
  amount: 12.5,
  type: 'expense',
  transactionDate: '2026-11-03',
  ...overrides,
});

describe('importDuplicatesSchema', () => {
  it('aceita linhas validas, com ou sem conta', () => {
    expect(importDuplicatesSchema.parse({ accountId: '33333333-3333-4333-8333-333333333333', items: [line()] }).items).toHaveLength(1);
    expect(importDuplicatesSchema.parse({ items: [line()] }).accountId).toBeUndefined();
    expect(importDuplicatesSchema.parse({ accountId: null, items: [] }).items).toEqual([]);
  });

  it('exige a data no formato AAAA-MM-DD', () => {
    expect(() => importDuplicatesSchema.parse({ items: [line({ transactionDate: '03/11/2026' })] })).toThrow();
    expect(() => importDuplicatesSchema.parse({ items: [line({ transactionDate: '2026-11-3' })] })).toThrow();
  });

  it('recusa tipo desconhecido, descricao vazia e conta que nao e uuid', () => {
    expect(() => importDuplicatesSchema.parse({ items: [line({ type: 'transfer' })] })).toThrow();
    expect(() => importDuplicatesSchema.parse({ items: [line({ description: '' })] })).toThrow();
    expect(() => importDuplicatesSchema.parse({ accountId: 'x', items: [] })).toThrow();
  });

  it('aceita a data de cobranca da fatura, opcional e no formato AAAA-MM-DD', () => {
    expect(importDuplicatesSchema.parse({ items: [line()], billingDate: '2025-05-01' }).billingDate).toBe('2025-05-01');
    expect(importDuplicatesSchema.parse({ items: [line()] }).billingDate).toBeUndefined();
    expect(() => importDuplicatesSchema.parse({ items: [line()], billingDate: '01/05/2025' })).toThrow();
  });

  it('limita o tamanho do lote', () => {
    expect(() => importDuplicatesSchema.parse({ items: Array.from({ length: 2001 }, () => line()) })).toThrow();
  });
});
