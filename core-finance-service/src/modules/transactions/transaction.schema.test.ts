// Regressao TX-02 (auditoria QA 2026-11-21): valor negativo, zero ou 1e15 (estoura o Decimal(12,2) e dava
// 500) e data livre ("banana" dava 500; "2026-02-31" virava 03/03) passavam pela borda.
import { bulkTransactionSchema, importDuplicatesSchema, listTransactionsSchema, transactionSchema, transferSchema, updateTransactionSchema } from './transaction.schema';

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

describe('listTransactionsSchema: ordenacao', () => {
  const list = (query: Record<string, unknown>) => listTransactionsSchema.safeParse(query);

  it('aceita cada campo ordenavel e as duas direcoes; sem eles, nada muda', () => {
    for (const sort of ['date', 'amount', 'description', 'category', 'account']) {
      expect(list({ sort, order: 'asc' }).success).toBe(true);
    }
    expect(list({ sort: 'amount', order: 'desc' }).success).toBe(true);
    expect(list({}).success).toBe(true);
  });

  it('recusa campo ou direcao desconhecidos (nao vira coluna de banco)', () => {
    expect(list({ sort: 'password' }).success).toBe(false);
    expect(list({ sort: 'amount; drop table', order: 'asc' }).success).toBe(false);
    expect(list({ sort: 'date', order: 'sideways' }).success).toBe(false);
  });
});

describe('listTransactionsSchema: periodo de varios meses', () => {
  const list = (query: Record<string, unknown>) => listTransactionsSchema.safeParse(query);

  it('sem fim, nada muda: mes unico, ano todo e sem periodo continuam valendo', () => {
    expect(list({}).success).toBe(true);
    expect(list({ month: '3', year: '2026' }).success).toBe(true);
    expect(list({ year: '2026' }).success).toBe(true);
  });

  it('aceita um intervalo, inclusive cruzando o ano e de um mes so', () => {
    expect(list({ month: '1', year: '2026', end_month: '3', end_year: '2026' }).success).toBe(true);
    expect(list({ month: '11', year: '2025', end_month: '2', end_year: '2026' }).success).toBe(true);
    expect(list({ month: '3', year: '2026', end_month: '3', end_year: '2026' }).success).toBe(true);
  });

  it('recusa o fim pela metade (so mes ou so ano)', () => {
    expect(list({ month: '1', year: '2026', end_month: '3' }).success).toBe(false);
    expect(list({ month: '1', year: '2026', end_year: '2026' }).success).toBe(false);
  });

  it('recusa o fim sem o inicio (mes e ano) e sem mes inicial (ano todo)', () => {
    expect(list({ end_month: '3', end_year: '2026' }).success).toBe(false);
    expect(list({ year: '2026', end_month: '3', end_year: '2026' }).success).toBe(false);
  });

  it('recusa o fim antes do inicio, com mensagem em portugues', () => {
    const result = list({ month: '3', year: '2026', end_month: '1', end_year: '2026' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toMatch(/fim.*antes.*in[ií]cio/i);
    expect(list({ month: '1', year: '2026', end_month: '12', end_year: '2025' }).success).toBe(false);
  });

  it('recusa ano absurdo (estourava a data e dava 500) no inicio e no fim', () => {
    expect(list({ month: '1', year: '2026', end_month: '3', end_year: '300000' }).success).toBe(false);
    expect(list({ month: '1', year: '300000' }).success).toBe(false);
    expect(list({ month: '1', year: '2100', end_month: '1', end_year: '2100' }).success).toBe(true);
  });

  it('recusa mes de fim fora de 1-12 e ano de fim abaixo de 2000', () => {
    expect(list({ month: '1', year: '2026', end_month: '13', end_year: '2026' }).success).toBe(false);
    expect(list({ month: '1', year: '2026', end_month: '0', end_year: '2026' }).success).toBe(false);
    expect(list({ month: '1', year: '2026', end_month: '3', end_year: '1999' }).success).toBe(false);
  });
});

describe('listTransactionsSchema: fora dos totais', () => {
  const list = (query: Record<string, unknown>) => listTransactionsSchema.safeParse(query);

  it('aceita include_excluded=true ou false e recusa outro valor', () => {
    expect(list({ include_excluded: 'true' }).success).toBe(true);
    expect(list({ include_excluded: 'false' }).success).toBe(true);
    expect(list({ include_excluded: 'sim' }).success).toBe(false);
  });
});

describe('updateTransactionSchema: mês da fatura', () => {
  it.each(['2026-11', null])('aceita %s', (billingMonth) => {
    expect(updateTransactionSchema.parse({ billingMonth }).billingMonth).toBe(billingMonth);
  });

  it.each(['2026-13', '2026-1', '2026-11-01', ''])('recusa "%s"', (billingMonth) => {
    expect(updateTransactionSchema.safeParse({ billingMonth }).success).toBe(false);
  });
});
