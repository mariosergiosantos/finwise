import { buildXlsx, buildZip, excelSerial, type SheetCell } from '../../test/helpers/xlsx-builder';
import {
  MAX_STATEMENT_BYTES,
  parseAmountToCents,
  parseInstallment,
  parseStatementDate,
  readStatement,
  StatementReadError,
} from './statement-reader';

/** Mesma estrutura do "Fatura paga" do Itau: resumo no alto, cabecalho so na linha 14, rodape depois do subtotal. */
function itauLikeSheet(): SheetCell[][] {
  const blank: SheetCell[] = [];
  return [
    [' '],
    blank,
    [null, 'Nome', 'Fulano de Tal'],
    [null, 'Agência', '0001'],
    [null, 'Conta', '12345-6'],
    blank,
    blank,
    [null, 'Fatura Paga - Novembro/2026'],
    [null, 'Cartão', null, null, null, null, 'Valor', null, 'Vencimento'],
    [null, 'Personnalite Black Mastercard - final 9007', null, 'Você pagou R$ 1.000,00 de', null, null, 1000, null, excelSerial('2026-11-03')],
    blank,
    blank,
    [null, 'Lançamentos'],
    [null, 'Data', 'Lançamento', 'Parcelamento', 'Valor', null, 'Titularidade', 'Nome', 'Tipo do cartão', 'Número do cartão'],
    [null, excelSerial('2026-10-03'), 'Pagamento Efetuado', null, -900, null, 'Titular', 'Fulano', 'Físico', '****9007'],
    [null, excelSerial('2026-10-25'), 'Dl *Uberrides Sao Paulo B', null, 63.78, null, 'Titular', 'Fulano', 'Virtual', '****7682'],
    [null, excelSerial('2026-10-26'), 'Shopee Moveis', null, -0.05, null, 'Titular', 'Fulano', 'Físico', '****9007'],
    [null, excelSerial('2025-08-17'), 'Samsung No Itau   Sao Paulo     Bra', 'Parcela 15 de 21', 213.8, null, 'Titular', 'Fulano', 'Físico', '****9007'],
    [null, excelSerial('2026-10-13'), 'Airbnb * Hmfx', 'Parcela 1 de 6', 402.5, null, 'Titular', 'Fulano', 'Virtual', '****7682'],
    [null, excelSerial('2026-10-10'), 'Petz Congonhas', null, 239.98 + 0.01, null, 'Titular', 'Fulano', 'Físico', '****9007'],
    [null, null, null, 'Subtotal  ', null],
    blank,
    blank,
    [null, 'Importante saber'],
    [null, 'As compras recentes levam até 48 horas para aparecer na fatura.'],
  ];
}

describe('readStatement (.xlsx, estrutura do Itaú)', () => {
  const result = readStatement(buildXlsx(itauLikeSheet()), 'fatura.xlsx');

  it('acha o cabeçalho depois do resumo e lê só os lançamentos (pagamento, subtotal e rodapé ficam de fora)', () => {
    expect(result.lines.map((line) => line.line)).toEqual([16, 17, 18, 19, 20]);
    expect(result.ignored).toEqual([{ line: 15, description: 'Pagamento Efetuado', reason: expect.any(String) }]);
  });

  it('lê total e vencimento do resumo', () => {
    expect(result.declaredTotalCents).toBe(100000);
    expect(result.dueDate).toBe('2026-11-03');
  });

  it('converte data serial do Excel, valor numérico (centavos exatos) e estorno negativo', () => {
    expect(result.lines[0]).toMatchObject({ date: '2026-10-25', signedCents: 6378, cardLast4: '7682' });
    expect(result.lines[1]).toMatchObject({ signedCents: -5 });
    // 239,98 + 0,01 em ponto flutuante (239.99000000000001) tem que virar exatamente 23999 centavos.
    expect(result.lines[4].signedCents).toBe(23999);
  });

  it('lê a parcela da coluna "Parcelamento" e mantém a data da compra original', () => {
    expect(result.lines[2]).toMatchObject({ date: '2025-08-17', installmentNumber: 15, installmentsTotal: 21 });
    expect(result.lines[3]).toMatchObject({ installmentNumber: 1, installmentsTotal: 6 });
    expect(result.lines[0]).toMatchObject({ installmentNumber: null, installmentsTotal: null });
  });

  it('a soma das linhas fecha com o total declarado', () => {
    expect(result.lines.reduce((sum, line) => sum + line.signedCents, 0)).toBe(6378 - 5 + 21380 + 40250 + 23999);
  });

  it('funciona também com as partes do zip apenas armazenadas (sem compressão)', () => {
    expect(readStatement(buildXlsx(itauLikeSheet(), { method: 0 }), 'fatura.xlsx').lines).toHaveLength(5);
  });
});

describe('readStatement (.csv)', () => {
  const csv = (text: string) => Buffer.from(text, 'utf-8');

  it('lê CSV brasileiro (; e vírgula decimal) com campos entre aspas', () => {
    const result = readStatement(
      csv('Data;Descrição;Valor\n03/10/2026;"PADARIA; DO ZÉ";"1.234,56"\n04/10/2026;Mercado;-10,00\n'),
      'fatura.csv',
    );
    expect(result.lines).toEqual([
      expect.objectContaining({ line: 2, date: '2026-10-03', description: 'PADARIA; DO ZÉ', signedCents: 123456 }),
      expect.objectContaining({ line: 3, signedCents: -1000 }),
    ]);
  });

  it('deduz o ano de datas dd/mm pelo vencimento (compra de dezembro em fatura de janeiro)', () => {
    const result = readStatement(csv('data;descricao;valor\n28/12;Presente;50,00\n05/01;Outro;20,00\n'), 'f.csv', {
      dueMonth: 1,
      dueYear: 2027,
    });
    expect(result.lines.map((line) => line.date)).toEqual(['2026-12-28', '2027-01-05']);
  });

  it('lê arquivos em Windows-1252 (acentos do banco)', () => {
    const latin1 = Buffer.from('Data;Descrição;Valor\n03/10/2026;Café São João;10,00\n', 'latin1');
    expect(readStatement(latin1, 'f.csv').lines[0].description).toBe('Café São João');
  });

  it('aceita colunas separadas de débito e crédito', () => {
    const result = readStatement(csv('Data,Descricao,Debito,Credito\n2026-10-03,Loja,"10.50",\n2026-10-04,Estorno,,3.20\n'), 'f.csv');
    expect(result.lines.map((line) => line.signedCents)).toEqual([1050, -320]);
  });

  it('"PAGTO CONTA TITULOS" (boleto pago com o cartão) é cobrança e conta; só pagamento da fatura fica de fora', () => {
    const result = readStatement(
      csv(
        'data,lançamento,valor\n2025-05-16,PAGTO CONTA TITULOS,195.18\n2025-05-16,JUROS PAGAMENTO CONTAS,4.67\n' +
          '2025-04-29,PAGAMENTO EFETUADO,-7436.83\n2025-04-30,PAGTO FATURA,-10.00\n2025-05-17,PGTO RECEBIDO,-5.00\n',
      ),
      'f.csv',
    );

    expect(result.lines.map((line) => line.description)).toEqual(['PAGTO CONTA TITULOS', 'JUROS PAGAMENTO CONTAS']);
    expect(result.ignored.map((line) => line.description)).toEqual(['PAGAMENTO EFETUADO', 'PAGTO FATURA', 'PGTO RECEBIDO']);
  });

  it('lê parcela do fim da descrição quando não há coluna própria', () => {
    const result = readStatement(csv('Data;Descricao;Valor\n03/10/2026;SAMSUNG NO ITAU 13/21;85,80\n'), 'f.csv');
    expect(result.lines[0]).toMatchObject({ installmentNumber: 13, installmentsTotal: 21 });
  });
});

describe('readStatement (erros: nunca adivinha)', () => {
  const csv = (text: string) => Buffer.from(text, 'utf-8');

  it('data inválida é erro com o número da linha, nunca "hoje"', () => {
    expect(() => readStatement(csv('Data;Descricao;Valor\n03/10/2026;Ok;1,00\n31/02/2026;Ruim;2,00\n'), 'f.csv')).toThrow(
      'Linha 3: data inválida ("31/02/2026").',
    );
  });

  it('valor inválido é erro com o número da linha', () => {
    expect(() => readStatement(csv('Data;Descricao;Valor\n03/10/2026;Ok;abc\n'), 'f.csv')).toThrow('Linha 2: valor inválido ("abc").');
  });

  it('descrição vazia com data é erro', () => {
    expect(() => readStatement(csv('Data;Descricao;Valor\n03/10/2026;;1,00\n'), 'f.csv')).toThrow('Linha 2: descrição vazia.');
  });

  it('sem cabeçalho reconhecível', () => {
    expect(() => readStatement(csv('a;b;c\n1;2;3\n'), 'f.csv')).toThrow('Não encontrei o cabeçalho');
  });

  it('sem nenhuma compra', () => {
    expect(() => readStatement(csv('Data;Descricao;Valor\n'), 'f.csv')).toThrow('Nenhuma compra encontrada');
  });

  it('arquivo vazio ou grande demais', () => {
    expect(() => readStatement(Buffer.alloc(0), 'f.csv')).toThrow('vazio');
    expect(() => readStatement(Buffer.alloc(MAX_STATEMENT_BYTES + 1), 'f.csv')).toThrow('maior que 5 MB');
  });

  it('formatos não suportados explicam o que fazer', () => {
    expect(() => readStatement(csv('x'), 'f.xls')).toThrow('.xls');
    expect(() => readStatement(csv('x'), 'f.pdf')).toThrow('Excel (.xlsx) ou CSV');
  });

  it('xlsx corrompido ou que não é zip', () => {
    expect(() => readStatement(csv('isto nao e um zip'), 'f.xlsx')).toThrow('Não consegui abrir o arquivo do Excel');
    const truncated = buildXlsx(itauLikeSheet()).subarray(0, 120);
    expect(() => readStatement(truncated, 'f.xlsx')).toThrow('Não consegui abrir o arquivo do Excel');
  });

  it('xlsx sem aba legível ou com parte declarada maior que o limite (zip bomb) é recusado', () => {
    const noSheet = buildZip([{ name: 'xl/workbook.xml', data: Buffer.from('<workbook/>') }]);
    expect(() => readStatement(noSheet, 'f.xlsx')).toThrow('Não consegui abrir o arquivo do Excel');

    const bomb = buildXlsx(itauLikeSheet());
    // Declara 100 MB descomprimidos na entrada da aba (diretorio central).
    const index = bomb.indexOf(Buffer.from('xl/worksheets/sheet1.xml'), bomb.lastIndexOf(Buffer.from('PK\x01\x02')));
    bomb.writeUInt32LE(100 * 1024 * 1024, index - 46 + 24);
    expect(() => readStatement(bomb, 'f.xlsx')).toThrow('Não consegui abrir o arquivo do Excel');
  });
});

describe('parseAmountToCents', () => {
  it.each([
    ['1.234,56', 123456],
    ['1234.56', 123456],
    ['-45,90', -4590],
    ['(45,90)', -4590],
    ['R$ 45,90', 4590],
    ['45,90-', -4590],
    ['1.234', 123400],
    ['12,5', 1250],
    ['70', 7000],
    ['+3,00', 300],
  ])('%s -> %d', (raw, cents) => {
    expect(parseAmountToCents(raw)).toBe(cents);
  });

  it('aceita número do Excel e arredonda para centavos', () => {
    expect(parseAmountToCents(63.78)).toBe(6378);
    expect(parseAmountToCents(-0.05)).toBe(-5);
    expect(parseAmountToCents(240.01000000000002)).toBe(24001);
  });

  it.each(['', 'abc', '1,234,5x', '12,345'])('recusa "%s"', (raw) => {
    expect(parseAmountToCents(raw)).toBeNull();
  });

  it('recusa número não finito', () => {
    expect(parseAmountToCents(Number.NaN)).toBeNull();
  });
});

describe('parseStatementDate', () => {
  const context = { dueMonth: 1, dueYear: 2027 };

  it.each([
    ['03/10/2026', '2026-10-03'],
    ['3/1/26', '2026-01-03'],
    ['2026-10-03', '2026-10-03'],
    ['2026-10-03T00:00:00Z', '2026-10-03'],
    ['03-10-2026', '2026-10-03'],
  ])('%s -> %s', (raw, expected) => {
    expect(parseStatementDate(raw)).toBe(expected);
  });

  it('dd/mm sem ano usa o vencimento; sem contexto não adivinha', () => {
    expect(parseStatementDate('28/12', context)).toBe('2026-12-28');
    expect(parseStatementDate('05/01', context)).toBe('2027-01-05');
    expect(parseStatementDate('28/12')).toBeNull();
  });

  it('serial do Excel só vale numa faixa plausível', () => {
    expect(parseStatementDate(46298)).toBe('2026-10-03');
    expect(parseStatementDate(12)).toBeNull();
    expect(parseStatementDate(9_999_999)).toBeNull();
  });

  it.each(['', 'ontem', '31/02/2026', '2026-13-01'])('recusa "%s"', (raw) => {
    expect(parseStatementDate(raw, context)).toBeNull();
  });
});

describe('parseInstallment', () => {
  it.each([
    ['Parcela 15 de 21', 15, 21],
    ['SAMSUNG NO ITAU   13/21', 13, 21],
    ['Alu*Alura Renova??12/12', 12, 12],
  ])('%s', (text, number, total) => {
    expect(parseInstallment(text)).toEqual({ number, total });
  });

  it.each(['', 'Loja 25/12/2026', 'Parcela 3 de 1', 'Parcela 0 de 3', 'Compra 1/1', 'sem parcela'])('ignora "%s"', (text) => {
    expect(parseInstallment(text)).toBeNull();
  });
});

describe('StatementReadError', () => {
  it('guarda a linha e prefixa a mensagem', () => {
    const error = new StatementReadError('algo', 7);
    expect(error.line).toBe(7);
    expect(error.message).toBe('Linha 7: algo');
    expect(new StatementReadError('geral').message).toBe('geral');
  });
});
