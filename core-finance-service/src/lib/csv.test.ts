import { CSV_BOM, buildCsv, csvText, formatDecimalPtBr } from './csv';

describe('csvText', () => {
  it('deixa texto simples como esta', () => {
    expect(csvText('Padaria Pao Quente')).toBe('Padaria Pao Quente');
    expect(csvText('Açaí com acentuação')).toBe('Açaí com acentuação');
  });

  it('coloca entre aspas o que tem separador, aspas ou quebra de linha, dobrando as aspas', () => {
    expect(csvText('Mercado; compras')).toBe('"Mercado; compras"');
    expect(csvText('Livro "O Hobbit"')).toBe('"Livro ""O Hobbit"""');
    expect(csvText('linha 1\nlinha 2')).toBe('"linha 1\nlinha 2"');
    expect(csvText('a\rb')).toBe('"a\rb"');
  });

  it.each(['=1+1', '+55 11 99999', '-cmd', '@SUM(A1)', '\tabc', '\rabc'])(
    'neutraliza formula em %j para a planilha nao executar',
    (value) => {
      expect(csvText(value).replace(/^"/, '')).toMatch(/^'/);
    },
  );

  it('neutraliza formula perigosa mesmo com separador junto', () => {
    expect(csvText('=HYPERLINK("http://x";"clique")')).toBe('"\'=HYPERLINK(""http://x"";""clique"")"');
  });

  it('trata null e undefined como vazio', () => {
    expect(csvText(null)).toBe('');
    expect(csvText(undefined)).toBe('');
  });
});

describe('formatDecimalPtBr', () => {
  it.each([
    [1250.5, '1250,50'],
    [-42, '-42,00'],
    [0, '0,00'],
    [0.1 + 0.2, '0,30'],
    [-0.005, '-0,01'],
  ])('%p -> %s', (value, expected) => {
    expect(formatDecimalPtBr(value)).toBe(expected);
  });
});

describe('buildCsv', () => {
  it('monta BOM, cabecalho, linhas com ; e CRLF no fim', () => {
    const csv = buildCsv(['Data', 'Descrição'], [['01/11/2026', 'Mercado'], ['02/11/2026', 'Luz']]);

    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv.slice(1)).toBe('Data;Descrição\r\n01/11/2026;Mercado\r\n02/11/2026;Luz\r\n');
  });

  it('sem linhas devolve so o cabecalho', () => {
    expect(buildCsv(['A', 'B'], []).slice(1)).toBe('A;B\r\n');
  });
});
