// Regressao TX-02 (auditoria QA 2026-11-21): valor negativo, zero ou 1e15 (estoura o Decimal(12,2) e dava
// 500) e data livre ("banana" dava 500; "2026-02-31" virava 03/03) passavam pela borda.
import { bulkTransactionSchema, importDuplicatesSchema, transactionSchema, transferSchema, updateTransactionSchema } from './transaction.schema';

const UUID = '11111111-1111-4111-8111-111111111111';
const body = (overrides: Record<string, unknown> = {}) => ({
  description: 'Padaria',
  amount: 12.5,
  type: 'expense',
  categoryId: UUID,
  transactionDate: '2026-11-21',
  ...overrides,
});

describe('transactionSchema (create)', () => {
  it('aceita valor positivo ate o teto e data de calendario', () => {
    expect(transactionSchema.safeParse(body()).success).toBe(true);
    expect(transactionSchema.safeParse(body({ amount: 9999999999.99 })).success).toBe(true);
  });

  it('recusa valor zero, negativo e acima do teto', () => {
    for (const amount of [0, -10, 1e15]) {
      expect(transactionSchema.safeParse(body({ amount })).success).toBe(false);
    }
  });

  it('recusa data que nao e de calendario, em transactionDate e billingDate', () => {
    expect(transactionSchema.safeParse(body({ transactionDate: 'banana' })).success).toBe(false);
    expect(transactionSchema.safeParse(body({ transactionDate: '2026-02-31' })).success).toBe(false);
    expect(transactionSchema.safeParse(body({ billingDate: '2026-02-30' })).success).toBe(false);
  });
});

describe('descricao do lancamento (TX-08)', () => {
  it('apara os espacos e recusa descricao vazia ou so com espacos', () => {
    expect(transactionSchema.safeParse(body({ description: '   ' })).success).toBe(false);
    expect(transactionSchema.safeParse(body({ description: '' })).success).toBe(false);
    const parsed = transactionSchema.parse(body({ description: '  Padaria  ' }));
    expect(parsed.description).toBe('Padaria');
  });

  it('recusa descricao acima de 255 caracteres e aceita exatamente 255', () => {
    expect(transactionSchema.safeParse(body({ description: 'a'.repeat(255) })).success).toBe(true);
    expect(transactionSchema.safeParse(body({ description: 'a'.repeat(256) })).success).toBe(false);
    expect(transactionSchema.safeParse(body({ description: 'a'.repeat(20000) })).success).toBe(false);
  });

  it('a edicao recusa descricao vazia; o teto de 255 e conferido no service (aceita a descricao inalterada)', () => {
    expect(updateTransactionSchema.safeParse({ description: '   ' }).success).toBe(false);
    expect(updateTransactionSchema.safeParse({ description: 'a'.repeat(256) }).success).toBe(true);
  });

  it('a importacao em lote nao e derrubada por uma linha longa do arquivo: corta em 255', () => {
    const item = { ...body({ description: `  ${'b'.repeat(400)}` }), subCategoryId: UUID };
    const parsed = bulkTransactionSchema.parse({ transactions: [item] });
    expect(parsed.transactions[0].description).toHaveLength(255);
  });
});

describe('updateTransactionSchema', () => {
  it('aplica as mesmas regras ao que vier no corpo', () => {
    expect(updateTransactionSchema.safeParse({ amount: -1 }).success).toBe(false);
    expect(updateTransactionSchema.safeParse({ amount: 1e15 }).success).toBe(false);
    expect(updateTransactionSchema.safeParse({ transactionDate: '2026-02-31' }).success).toBe(false);
    expect(updateTransactionSchema.safeParse({ amount: 5, transactionDate: '2026-02-28' }).success).toBe(true);
  });
});

describe('importacao em lote', () => {
  const item = (overrides: Record<string, unknown> = {}) => ({ ...body(), subCategoryId: UUID, ...overrides });

  it('bulk recusa negativo, acima do teto e data invalida', () => {
    expect(bulkTransactionSchema.safeParse({ transactions: [item()] }).success).toBe(true);
    expect(bulkTransactionSchema.safeParse({ transactions: [item({ amount: -1 })] }).success).toBe(false);
    expect(bulkTransactionSchema.safeParse({ transactions: [item({ amount: 1e15 })] }).success).toBe(false);
    expect(bulkTransactionSchema.safeParse({ transactions: [item({ transactionDate: '2026-02-31' })] }).success).toBe(false);
  });

  // O parser de fatura pode devolver uma linha "0,00": ela nao derruba o lote inteiro.
  it('bulk aceita valor zero vindo do arquivo', () => {
    expect(bulkTransactionSchema.safeParse({ transactions: [item({ amount: 0 })] }).success).toBe(true);
  });

  it('checagem de duplicatas segue as regras do bulk', () => {
    const line = { description: 'Padaria', amount: 0, type: 'expense', transactionDate: '2026-11-21' };
    expect(importDuplicatesSchema.safeParse({ items: [line] }).success).toBe(true);
    expect(importDuplicatesSchema.safeParse({ items: [{ ...line, amount: -1 }] }).success).toBe(false);
    expect(importDuplicatesSchema.safeParse({ items: [{ ...line, amount: 1e15 }] }).success).toBe(false);
    expect(importDuplicatesSchema.safeParse({ items: [{ ...line, transactionDate: '2026-02-31' }] }).success).toBe(false);
  });
});

describe('transferSchema', () => {
  const transfer = { fromAccountId: UUID, toAccountId: '22222222-2222-4222-8222-222222222222', amount: 10, date: '2026-11-21' };

  it('recusa data inexistente e valor acima do teto', () => {
    expect(transferSchema.safeParse(transfer).success).toBe(true);
    expect(transferSchema.safeParse({ ...transfer, date: '2026-02-31' }).success).toBe(false);
    expect(transferSchema.safeParse({ ...transfer, amount: 1e15 }).success).toBe(false);
  });
});
