jest.mock('pdf-parse', () => jest.fn());

jest.mock('../../lib/logger.decorator', () => ({
  Logged: () => (ctor: any) =>
    class extends ctor {
      constructor(...args: any[]) {
        super(...args);
        (this as any).logger = { debug() {}, info() {}, warn() {}, error() {} };
      }
    },
}));

const pdfParse = require('pdf-parse') as jest.Mock;
import { InvoiceParserService } from './invoice.parser.service';

const service = new InvoiceParserService();
const priv = service as any;

describe('InvoiceParserService.parse', () => {
  beforeEach(() => jest.clearAllMocks());

  it('processa PDF via pdf-parse e extrai transações por padrão data/desc/valor', async () => {
    pdfParse.mockResolvedValue({ text: '10/05/2024 Mercado Central 150,00\n', numpages: 1 });
    const result = await service.parse(Buffer.from('x'), 'application/pdf', 'fatura.pdf');
    expect(pdfParse).toHaveBeenCalled();
    expect(result[0]).toMatchObject({ rawDescription: 'Mercado Central', rawAmount: 15000, date: '2024-05-10', type: 'expense' });
  });

  it('processa CSV quando mimetype text/csv', async () => {
    const csv = 'data;descricao;valor\n10/05/2024;Padaria;12,50\n';
    const result = await service.parse(Buffer.from(csv), 'text/csv', 'extrato.csv');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ rawDescription: 'Padaria', rawAmount: 1250, type: 'expense' });
  });

  it('usa parseCSV como fallback para mimetype desconhecido', async () => {
    const csv = 'data,descricao,valor\n2024-05-10,Loja,-30.00\n';
    const result = await service.parse(Buffer.from(csv), 'application/octet-stream', 'arquivo.txt');
    expect(result[0]).toMatchObject({ rawDescription: 'Loja', rawAmount: 3000, type: 'income' });
  });
});

describe('InvoiceParserService.parseCSV', () => {
  it('retorna vazio quando não há linhas', () => {
    expect(priv.parseCSV('   \n  ')).toEqual([]);
  });

  it('detecta colunas por posição quando sem header reconhecível e ignora linhas inválidas', () => {
    const csv = 'col1;col2;col3\n01/02/2024;Conta;100,00\nlinhaunica\n;;\n';
    const result = priv.parseCSV(csv);
    expect(result).toHaveLength(1);
    expect(result[0].rawDescription).toBe('Conta');
  });

  it('pula linha cujo valor não é parseável', () => {
    const csv = 'data;descricao;valor\n01/02/2024;Item;abc\n';
    expect(priv.parseCSV(csv)).toEqual([]);
  });
});

describe('InvoiceParserService.extractFromText', () => {
  it('ignora linhas de cabeçalho de fatura e aplica pattern2 (desc antes da data)', () => {
    const text = [
      'Total da fatura 999,99',
      'Compra Online 05/06/2024 -30,00',
    ].join('\n');
    const result = priv.extractFromText(text);
    expect(result).toEqual([
      { rawDescription: 'Compra Online', rawAmount: 3000, date: '2024-06-05', type: 'income' },
    ]);
  });
});

describe('InvoiceParserService.parseAmount', () => {
  it.each([
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    ['12,5', 1250],
    ['100.00', 10000],
    ['R$ 50,00', 5000],
  ])('converte %s em centavos %i', (raw, expected) => {
    expect(priv.parseAmount(raw)).toBe(expected);
  });

  // IMP-05: ponto como milhar sem centavos (pt-BR) e ponto decimal (en-US) convivem.
  it.each([
    ['1.500', 150000],
    ['-1.500', -150000],
    ['12.345.678', 1234567800],
    ['R$ 2.000', 200000],
    ['1,500', 150000],
    ['1.50', 150],
    ['10.5', 1050],
    ['0.500', 50],
    ['1500', 150000],
    ['-50.00', -5000],
  ])('milhar x decimal: %s vira %i centavos', (raw, expected) => {
    expect(priv.parseAmount(raw)).toBe(expected);
  });

  it.each(['', '   ', '-', '+', 'abc'])('retorna null para entrada inválida %s', (raw) => {
    expect(priv.parseAmount(raw)).toBeNull();
  });
});

describe('InvoiceParserService: data que não existe no calendário', () => {
  it.each(['31/02/2026', '12/31/2026', '2026-31-12', '2026-02-30', '29/02/2025', '00/05/2026'])(
    'parseDate(%s) devolve null em vez de uma data inválida',
    (raw) => {
      expect(priv.parseDate(raw)).toBeNull();
    },
  );

  it('29/02 de ano bissexto continua valendo', () => {
    expect(priv.parseDate('29/02/2024')).toBe('2024-02-29');
  });

  it('29/02 sem ano num ano de referência não bissexto é descartado', () => {
    expect(priv.parseDate('29/02', { referenceMonth: 3, referenceYear: 2025 })).toBeNull();
  });

  it('CSV descarta a linha com data inválida, mantém as outras e avisa só a contagem', () => {
    const warn = jest.spyOn(priv.logger, 'warn');
    const csv = 'data;descricao;valor\n31/02/2026;Loja Fantasma;10,00\n10/02/2026;Padaria;5,00\n';

    expect(priv.parseCSV(csv).map((row: any) => row.rawDescription)).toEqual(['Padaria']);
    expect(warn).toHaveBeenCalledWith({ discarded: 1 }, expect.any(String));
    expect(JSON.stringify(warn.mock.calls)).not.toContain('Loja Fantasma');
    warn.mockRestore();
  });

  it('PDF também descarta a linha com data inválida', () => {
    const text = '31/02/2026 Loja Fantasma 10,00\n10/02/2026 Padaria 5,00';
    expect(priv.extractFromText(text).map((row: any) => row.rawDescription)).toEqual(['Padaria']);
  });
});

describe('InvoiceParserService.parseDate', () => {
  it('mantém formato ISO', () => {
    expect(priv.parseDate('2024-05-10')).toBe('2024-05-10');
  });

  it('converte dd/mm/yyyy e dd-mm-yy', () => {
    expect(priv.parseDate('10/05/2024')).toBe('2024-05-10');
    expect(priv.parseDate('1/2/24')).toBe('2024-02-01');
  });

  it('guarda a hora quando o arquivo traz data e hora', () => {
    expect(priv.parseDate('2024-05-10T21:26')).toBe('2024-05-10T21:26:00');
    expect(priv.parseDate('2024-05-10 21:26:05')).toBe('2024-05-10T21:26:05');
    expect(priv.parseDate('10/05/2024 21:26')).toBe('2024-05-10T21:26:00');
    expect(priv.parseDate('10/05/2024 25:00')).toBeNull();
    expect(priv.parseDate('31/02/2024 10:00')).toBeNull();
  });

  describe('dd/mm sem ano (IMP-04)', () => {
    beforeEach(() => jest.useFakeTimers({ now: new Date('2026-11-21T12:00:00Z') }));
    afterEach(() => jest.useRealTimers());

    it('sem referência usa o ano corrente quando a data não fica no futuro', () => {
      expect(priv.parseDate('10/05')).toBe('2026-05-10');
      expect(priv.parseDate('21/11')).toBe('2026-11-21');
    });

    it('sem referência nunca gera data futura: dezembro em novembro é do ano anterior', () => {
      expect(priv.parseDate('15/12')).toBe('2025-12-15');
      expect(priv.parseDate('22/11')).toBe('2025-11-22');
    });

    it('com mês/ano de referência, mês depois do de referência é do ano anterior', () => {
      const reference = { referenceMonth: 1, referenceYear: 2026 };
      expect(priv.parseDate('15/12', reference)).toBe('2025-12-15');
      expect(priv.parseDate('05/01', reference)).toBe('2026-01-05');
    });

    it('com referência no passado mantém o ano da referência', () => {
      expect(priv.parseDate('10/03', { referenceMonth: 4, referenceYear: 2024 })).toBe('2024-03-10');
    });

    it('mesmo com referência, data que cairia no futuro volta um ano', () => {
      expect(priv.parseDate('15/12', { referenceMonth: 12, referenceYear: 2026 })).toBe('2025-12-15');
    });

    it('a referência chega do parse() até o CSV', async () => {
      const csv = 'data;descricao;valor\n15/12;Loja;10,00\n';
      const result = await service.parse(Buffer.from(csv), 'text/csv', 'fatura.csv', { referenceMonth: 1, referenceYear: 2025 });
      expect(result[0].date).toBe('2024-12-15');
    });
  });

  it('usa Date() para formatos parseáveis genéricos', () => {
    expect(priv.parseDate('2024/05/10')).toBe('2024-05-10');
  });

  it('retorna data de hoje quando raw vazio', () => {
    const today = new Date().toISOString().split('T')[0];
    expect(priv.parseDate('')).toBe(today);
  });

  it('retorna fallback de hoje quando não parseável', () => {
    const today = new Date().toISOString().split('T')[0];
    expect(priv.parseDate('xyz-invalido')).toBe(today);
  });
});

describe('InvoiceParserService helpers', () => {
  it('detectDelimiter reconhece ; \\t e , (default)', () => {
    expect(priv.detectDelimiter('a;b')).toBe(';');
    expect(priv.detectDelimiter('a\tb')).toBe('\t');
    expect(priv.detectDelimiter('a,b')).toBe(',');
  });

  it('findColumnIndex retorna -1 quando nenhum candidato encontrado', () => {
    expect(priv.findColumnIndex(['x', 'y'], ['data'])).toBe(-1);
  });

  it('splitCsvLine respeita aspas', () => {
    expect(priv.splitCsvLine('a;"b;c";d', ';')).toEqual(['a', 'b;c', 'd']);
  });
});

describe('InvoiceParserService: sinal conforme o tipo da conta (IMP-03)', () => {
  const nubankConta = 'Data,Valor,Identificador,Descrição\n10/11/2026,-50.00,abc,Compra no débito\n11/11/2026,3000.00,def,Transferência recebida\n';

  it('extrato de conta (não cartão): negativo é despesa e positivo é receita', async () => {
    const result = await service.parse(Buffer.from(nubankConta), 'text/csv', 'extrato.csv', { accountKind: 'account' });
    expect(result).toEqual([
      { rawDescription: 'Compra no débito', rawAmount: 5000, date: '2026-11-10', type: 'expense' },
      { rawDescription: 'Transferência recebida', rawAmount: 300000, date: '2026-11-11', type: 'income' },
    ]);
  });

  it('cartão segue a convenção de fatura: positivo é despesa', async () => {
    const result = await service.parse(Buffer.from(nubankConta), 'text/csv', 'fatura.csv', { accountKind: 'card' });
    expect(result.map((row) => row.type)).toEqual(['income', 'expense']);
  });

  it('sem conta informada mantém a convenção de fatura', async () => {
    const result = await service.parse(Buffer.from(nubankConta), 'text/csv', 'fatura.csv');
    expect(result.map((row) => row.type)).toEqual(['income', 'expense']);
  });

  it('PDF de extrato de conta também usa o sinal de extrato', async () => {
    pdfParse.mockResolvedValue({ text: '10/05/2024 Mercado Central -150,00\n11/05/2024 Salario 2.000,00\n', numpages: 1 });
    const result = await service.parse(Buffer.from('x'), 'application/pdf', 'extrato.pdf', { accountKind: 'account' });
    expect(result.map((row) => [row.rawDescription, row.type])).toEqual([['Mercado Central', 'expense'], ['Salario', 'income']]);
  });

  it.each(['account', 'card', undefined] as const)('só a coluna Débito: é despesa em módulo, qualquer que seja a conta (%s)', (accountKind) => {
    const csv = 'Data;Histórico;Débito;Saldo\n05/11/2026;MERCADO;150,00;850,00\n06/11/2026;TARIFA;-12,00;838,00\n';
    expect(priv.parseCSV(csv, { accountKind })).toEqual([
      { rawDescription: 'MERCADO', rawAmount: 15000, date: '2026-11-05', type: 'expense' },
      { rawDescription: 'TARIFA', rawAmount: 1200, date: '2026-11-06', type: 'expense' },
    ]);
  });

  it.each(['account', 'card', undefined] as const)('só a coluna Crédito: é receita em módulo, qualquer que seja a conta (%s)', (accountKind) => {
    const csv = 'Data;Histórico;Crédito (R$)\n05/11/2026;ESTORNO;30,00\n';
    expect(priv.parseCSV(csv, { accountKind })).toEqual([
      { rawDescription: 'ESTORNO', rawAmount: 3000, date: '2026-11-05', type: 'income' },
    ]);
  });

  it('"Valor Débito" sozinho também segue o nome da coluna', () => {
    const csv = 'Data;Descrição;Valor Débito\n05/11/2026;MERCADO;150,00\n';
    expect(priv.parseCSV(csv, { accountKind: 'account' })[0]).toMatchObject({ rawAmount: 15000, type: 'expense' });
  });

  it('colunas Débito/Crédito não dependem do tipo da conta', () => {
    const csv = 'Data;Histórico;Crédito;Débito\n05/11/2026;SALARIO;10,00;\n06/11/2026;MERCADO;;5,00\n';
    expect(priv.parseCSV(csv, { accountKind: 'account' }).map((row: any) => row.type)).toEqual(['income', 'expense']);
  });
});

describe('InvoiceParserService.parseCSV: preâmbulo antes do cabeçalho e linhas de total', () => {
  it('acha o cabeçalho depois do preâmbulo do banco e ignora as linhas de total', () => {
    const csv = [
      'Extrato de: Agência 1234 Conta 56789-0',
      '',
      'Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)',
      '01/11/2026;SALDO ANTERIOR;;;;1.000,00',
      '05/11/2026;SALARIO;123;5.000,00;;6.000,00',
      '06/11/2026;MERCADO;456;;150,00;5.850,00',
      ';Total;;5.000,00;150,00;',
      'Total;;;5.000,00;150,00;',
    ].join('\n');

    expect(priv.parseCSV(csv)).toEqual([
      { rawDescription: 'SALARIO', rawAmount: 500000, date: '2026-11-05', type: 'income' },
      { rawDescription: 'MERCADO', rawAmount: 15000, date: '2026-11-06', type: 'expense' },
    ]);
  });

  it('subtotal e total da fatura também ficam de fora; pagamento da fatura não (o hub decide)', () => {
    const csv = 'Data,Descrição,Valor\n10/11/2026,Padaria,12.00\n10/11/2026,Subtotal,12.00\n,Total da fatura,12.00\n11/11/2026,Pagamento recebido,-500.00\n';
    expect(priv.parseCSV(csv).map((row: any) => row.rawDescription)).toEqual(['Padaria', 'Pagamento recebido']);
  });
});

describe('InvoiceParserService.parseCSV: cabeçalho com acento e colunas Crédito/Débito (IMP-01)', () => {
  const bradesco = [
    'Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)',
    '05/11/2026;SALARIO;123;5.000,00;;5.000,00',
    '06/11/2026;MERCADO;456;;150,00;4.850,00',
  ].join('\n');

  it('débito vira despesa, crédito vira receita e o saldo é ignorado', () => {
    expect(priv.parseCSV(bradesco)).toEqual([
      { rawDescription: 'SALARIO', rawAmount: 500000, date: '2026-11-05', type: 'income' },
      { rawDescription: 'MERCADO', rawAmount: 15000, date: '2026-11-06', type: 'expense' },
    ]);
  });

  it('aceita débito com sinal negativo e pula linha sem valor nas duas colunas', () => {
    const csv = 'Data;Descrição;Débito;Crédito\n01/11/2026;Padaria;-12,50;\n02/11/2026;Linha vazia;;\n';
    expect(priv.parseCSV(csv)).toEqual([
      { rawDescription: 'Padaria', rawAmount: 1250, date: '2026-11-01', type: 'expense' },
    ]);
  });

  it('casa cabeçalho com acento nas colunas de descrição e de data', () => {
    const csv = 'Dt Lançamento;Título;Valor\n01/11/2026;Cinema;40,00\n';
    expect(priv.parseCSV(csv)[0]).toMatchObject({ rawDescription: 'Cinema', rawAmount: 4000, date: '2026-11-01' });
  });
});
