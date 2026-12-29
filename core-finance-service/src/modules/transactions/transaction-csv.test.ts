import { CSV_BOM } from '../../lib/csv';
import { buildTransactionsCsv, type ExportableTransaction } from './transaction-csv';

function tx(overrides: Partial<ExportableTransaction> = {}): ExportableTransaction {
  return {
    description: 'Mercado',
    amount: 42.5,
    type: 'expense',
    status: 'confirmed',
    transactionDate: new Date('2026-05-10T00:00:00.000Z'),
    billingDate: new Date('2026-06-05T00:00:00.000Z'),
    installmentNumber: null,
    installmentsTotal: null,
    transferGroupId: null,
    category: { name: 'Alimentação' },
    subCategory: { name: 'Mercado' },
    account: { name: 'Nubank' },
    ...overrides,
  };
}

const lines = (csv: string) => csv.slice(1).split('\r\n');

describe('buildTransactionsCsv', () => {
  it('abre com BOM e cabecalho em portugues', () => {
    const csv = buildTransactionsCsv([]);

    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(lines(csv)[0]).toBe('Data;Competência;Descrição;Categoria;Subcategoria;Conta;Tipo;Valor;Status;Parcela;Mês da fatura');
  });

  it('despesa sai negativa, com data dd/MM/yyyy e decimal com virgula', () => {
    const [, row] = lines(buildTransactionsCsv([tx()]));

    expect(row).toBe('10/05/2026;05/06/2026;Mercado;Alimentação;Mercado;Nubank;Despesa;-42,50;Confirmada;;');
  });

  it('mostra o mês da fatura como MM/aaaa na última coluna', () => {
    const [, row] = lines(buildTransactionsCsv([tx({ billingMonth: new Date('2026-12-01T00:00:00.000Z') })]));

    expect(row.endsWith(';Confirmada;;12/2026')).toBe(true);
  });

  it('receita sai positiva', () => {
    const [, row] = lines(buildTransactionsCsv([tx({ type: 'income', amount: 1250.5, description: 'Salário' })]));

    expect(row).toContain(';Receita;1250,50;');
  });

  it('transferencia aparece como tal, mantendo o sinal de cada ponta', () => {
    const out = lines(buildTransactionsCsv([tx({ transferGroupId: 'g1' }), tx({ transferGroupId: 'g1', type: 'income' })]));

    expect(out[1]).toContain(';Transferência;-42,50;');
    expect(out[2]).toContain(';Transferência;42,50;');
  });

  it('aporte em meta aparece como tal (nas duas pontas), em vez de transferência', () => {
    const out = lines(buildTransactionsCsv([
      tx({ transferGroupId: 'g1', goalContributionId: 'c1' }),
      tx({ transferGroupId: 'g1', goalContributionId: 'c1', type: 'income' }),
    ]));

    expect(out[1]).toContain(';Aporte em meta;-42,50;');
    expect(out[2]).toContain(';Aporte em meta;42,50;');
  });

  it('aporte e resgate de investimento aparecem como tal, em vez de transferência', () => {
    const out = lines(buildTransactionsCsv([
      tx({ transferGroupId: 'g1', investmentMovementId: 'm1' }),
      tx({ transferGroupId: 'g2', investmentMovementId: 'm2', type: 'income' }),
    ]));

    expect(out[1]).toContain(';Aporte em investimento;-42,50;');
    expect(out[2]).toContain(';Resgate de investimento;42,50;');
  });

  it('mostra a parcela como n/total e os status em portugues', () => {
    const out = lines(buildTransactionsCsv([
      tx({ installmentNumber: 2, installmentsTotal: 10, status: 'pending' }),
      tx({ status: 'review' }),
    ]));

    expect(out[1]).toMatch(/;Pendente;2\/10;$/);
    expect(out[2]).toMatch(/;Em revisão;;$/);
  });

  it('campos vazios (sem categoria, subcategoria ou conta) ficam em branco', () => {
    const [, row] = lines(buildTransactionsCsv([tx({ category: null, subCategory: null, account: null })]));

    expect(row).toBe('10/05/2026;05/06/2026;Mercado;;;;Despesa;-42,50;Confirmada;;');
  });

  it('protege descricao contra formula e escapa separador e aspas', () => {
    const out = lines(buildTransactionsCsv([
      tx({ description: '=HYPERLINK("http://x")' }),
      tx({ description: 'Padaria; pão "quente"' }),
    ]));

    expect(out[1].split(';')[2].startsWith('"\'=HYPERLINK')).toBe(true);
    expect(out[2]).toContain('"Padaria; pão ""quente"""');
  });

  it('le as datas em UTC: nao volta um dia em fuso negativo', () => {
    const [, row] = lines(buildTransactionsCsv([tx({ transactionDate: new Date('2026-01-01T00:00:00.000Z') })]));

    expect(row.startsWith('01/01/2026;')).toBe(true);
  });
});
