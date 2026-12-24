jest.mock('../../lib/prisma', () => ({
  prisma: { transaction: { findMany: jest.fn() } },
}));

import { prisma } from '../../lib/prisma';
import { findImportDuplicates, normalizeForDuplicate } from './import-duplicates';

const findMany = prisma.transaction.findMany as jest.Mock;

const existing = (description: string, amount: number, type: 'income' | 'expense', date: string) => ({
  description,
  amount: String(amount),
  type,
  transactionDate: new Date(`${date}T00:00:00.000Z`),
});
const item = (description: string, amount: number, date: string, type: 'income' | 'expense' = 'expense') => ({
  description,
  amount,
  type,
  transactionDate: date,
});

beforeEach(() => jest.resetAllMocks());

describe('normalizeForDuplicate', () => {
  it('ignora caixa, acentos, pontuacao e espacos repetidos', () => {
    expect(normalizeForDuplicate('  PÃO de  Açúcar *Loja-12 ')).toBe('pao de acucar loja 12');
  });

  it('descricoes que so diferem na formatacao dao a mesma chave', () => {
    expect(normalizeForDuplicate('Netflix.com')).toBe(normalizeForDuplicate('NETFLIX COM'));
  });
});

describe('findImportDuplicates', () => {
  it('sem itens, nao consulta o banco', async () => {
    expect(await findImportDuplicates('u1', 'acc-1', [])).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('marca a linha que ja existe na mesma conta, dia, valor, tipo e descricao', async () => {
    findMany.mockResolvedValue([existing('Padaria Central', 12.5, 'expense', '2026-11-03')]);

    const result = await findImportDuplicates('u1', 'acc-1', [
      item('PADARIA CENTRAL', 12.5, '2026-11-03'),
      item('Padaria Central', 12.5, '2026-11-04'),
      item('Padaria Central', 13, '2026-11-03'),
      item('Padaria Central', 12.5, '2026-11-03', 'income'),
      item('Mercado', 12.5, '2026-11-03'),
    ]);

    expect(result).toEqual([true, false, false, false, false]);
  });

  // Duas compras iguais no mesmo dia são legítimas: com só uma já existente, só uma é duplicata.
  it('conta ocorrencias: uma existente marca so uma das duas linhas iguais do arquivo', async () => {
    findMany.mockResolvedValue([existing('Cafe', 8, 'expense', '2026-11-03')]);

    const result = await findImportDuplicates('u1', 'acc-1', [item('Cafe', 8, '2026-11-03'), item('Cafe', 8, '2026-11-03')]);

    expect(result).toEqual([true, false]);
  });

  it('com duas existentes, as duas linhas iguais sao duplicatas', async () => {
    findMany.mockResolvedValue([existing('Cafe', 8, 'expense', '2026-11-03'), existing('Cafe', 8, 'expense', '2026-11-03')]);

    expect(await findImportDuplicates('u1', 'acc-1', [item('Cafe', 8, '2026-11-03'), item('Cafe', 8, '2026-11-03')])).toEqual([true, true]);
  });

  it('compara o valor em centavos, sem erro de ponto flutuante', async () => {
    findMany.mockResolvedValue([existing('Loja', 0.3, 'expense', '2026-11-03')]);

    expect(await findImportDuplicates('u1', 'acc-1', [item('Loja', 0.1 + 0.2, '2026-11-03')])).toEqual([true]);
  });

  it('consulta so as transacoes do usuario, da conta e do intervalo de datas do arquivo', async () => {
    findMany.mockResolvedValue([]);

    await findImportDuplicates('u1', 'acc-1', [item('A', 1, '2026-11-10'), item('B', 2, '2026-11-02')]);

    const where = findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ userId: 'u1', accountId: 'acc-1' });
    expect(where.transactionDate.gte).toEqual(new Date('2026-11-02T00:00:00.000Z'));
    // Ate o fim do ultimo dia: a coluna guarda hora e a duplicata e comparada por dia.
    expect(where.transactionDate.lte).toEqual(new Date('2026-11-10T23:59:59.999Z'));
  });

  it('sem conta, so compara com o que tambem nao tem conta', async () => {
    findMany.mockResolvedValue([]);

    await findImportDuplicates('u1', null, [item('A', 1, '2026-11-10')]);

    expect(findMany.mock.calls[0][0].where.accountId).toBeNull();
  });

  describe('parcela de fatura (data gravada no mes da fatura)', () => {
    const parcel = (date: string) => existing('ALIANCA AMERICA ID03/09', 307.24, 'expense', date);

    it('acha a parcela ja gravada no mes de fechamento, mesmo o arquivo trazendo a data da compra', async () => {
      findMany.mockResolvedValue([parcel('2025-04-24')]);

      const result = await findImportDuplicates(
        'u1', 'acc-1', [item('ALIANCA AMERICA ID03/09', 307.24, '2025-01-02')], '2025-05-01',
      );

      expect(result).toEqual([true]);
      const range = findMany.mock.calls[0][0].where.transactionDate;
      expect(range.gte.toISOString()).toBe('2025-01-02T00:00:00.000Z');
      expect(range.lte.toISOString()).toBe('2025-04-24T23:59:59.999Z');
    });

    it('ainda acha a parcela antiga gravada com a data da compra (antes do backfill)', async () => {
      findMany.mockResolvedValue([parcel('2025-01-02')]);

      const result = await findImportDuplicates(
        'u1', 'acc-1', [item('ALIANCA AMERICA ID03/09', 307.24, '2025-01-02')], '2025-05-01',
      );

      expect(result).toEqual([true]);
    });

    it('uma parcela gravada so cobre uma linha do arquivo', async () => {
      findMany.mockResolvedValue([parcel('2025-04-24')]);

      const result = await findImportDuplicates('u1', 'acc-1', [
        item('ALIANCA AMERICA ID03/09', 307.24, '2025-01-02'),
        item('ALIANCA AMERICA ID03/09', 307.24, '2025-01-02'),
      ], '2025-05-01');

      expect(result).toEqual([true, false]);
    });

    it('sem data de cobranca compara so pela data do arquivo', async () => {
      findMany.mockResolvedValue([parcel('2025-04-24')]);

      const result = await findImportDuplicates('u1', 'acc-1', [item('ALIANCA AMERICA ID03/09', 307.24, '2025-01-02')]);

      expect(result).toEqual([false]);
    });
  });
});
