import { buildXlsx, buildZip } from '../../test/helpers/xlsx-builder';
import { readXlsxTable } from './xlsx-reader';

const zipWithSheet = (sheetXml: string, extra: Array<{ name: string; data: string }> = []) =>
  buildZip([
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheetXml) },
    ...extra.map((file) => ({ name: file.name, data: Buffer.from(file.data) })),
  ]);

const toZipFiles = (files: Array<{ name: string; data: string }>) => files.map((file) => ({ name: file.name, data: Buffer.from(file.data) }));

describe('readXlsxTable', () => {
  it('devolve as linhas pelo número da linha do Excel (linhas vazias viram []) e deixa lacunas como ""', () => {
    const rows = readXlsxTable(buildXlsx([['a'], [], [null, 'b', 7]]));

    expect(rows[0]).toEqual(['a']);
    expect(rows[1]).toEqual([]);
    expect(rows[2]).toEqual(['', 'b', 7]);
  });

  it('decodifica entidades XML e referências numéricas nas strings', () => {
    const rows = readXlsxTable(buildXlsx([['Padaria & Cia', 'A < B > C', 'Aspas "x"']]));
    expect(rows[0]).toEqual(['Padaria & Cia', 'A < B > C', 'Aspas "x"']);

    const sheet =
      '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Caf&#233; &#x41; &apos;ok&apos;</t></is></c></row></sheetData></worksheet>';
    expect(readXlsxTable(zipWithSheet(sheet))[0]).toEqual(["Café A 'ok'"]);
  });

  it('lê texto de fórmula (t="str"), booleano/erro como texto e número não finito como texto', () => {
    const sheet =
      '<worksheet><sheetData><row r="1"><c r="A1" t="str"><v>R$ 10,00</v></c><c r="B1" t="b"><v>1</v></c><c r="C1"><v>12abc</v></c><c r="D1"><v>3.5</v></c></row></sheetData></worksheet>';
    expect(readXlsxTable(zipWithSheet(sheet))[0]).toEqual(['R$ 10,00', '1', '12abc', 3.5]);
  });

  it('ignora células sem valor e colunas além do limite', () => {
    const sheet =
      '<worksheet><sheetData><row r="1"><c r="A1"/><c r="B1"></c><c r="C1"><v>5</v></c><c r="ZZZ1"><v>9</v></c></row></sheetData></worksheet>';
    expect(readXlsxTable(zipWithSheet(sheet))[0]).toEqual(['', '', 5]);
  });

  it('segue o rels para achar a aba quando ela não é sheet1.xml', () => {
    const files = [
      { name: 'xl/workbook.xml', data: '<workbook xmlns:r="r"><sheets><sheet name="X" r:id="rId9"/></sheets></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId9" Target="worksheets/aba-principal.xml"/></Relationships>' },
      { name: 'xl/worksheets/aba-principal.xml', data: '<worksheet><sheetData><row r="1"><c r="A1"><v>42</v></c></row></sheetData></worksheet>' },
    ];
    expect(readXlsxTable(buildZip(toZipFiles(files)))[0]).toEqual([42]);

    const absolute = [
      { name: 'xl/workbook.xml', data: '<workbook xmlns:r="r"><sheets><sheet name="X" r:id="rId1"/></sheets></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Target="/xl/worksheets/outra.xml"/></Relationships>' },
      { name: 'xl/worksheets/outra.xml', data: '<worksheet><sheetData><row r="1"><c r="A1"><v>7</v></c></row></sheetData></worksheet>' },
    ];
    expect(readXlsxTable(buildZip(toZipFiles(absolute)))[0]).toEqual([7]);
  });

  it('recusa linha fora do intervalo, planilha sem linhas e método de compressão desconhecido', () => {
    expect(() => readXlsxTable(zipWithSheet('<worksheet><sheetData><row r="0"><c r="A1"><v>1</v></c></row></sheetData></worksheet>'))).toThrow(
      'Não consegui abrir',
    );
    expect(() => readXlsxTable(zipWithSheet('<worksheet><sheetData></sheetData></worksheet>'))).toThrow('Não consegui abrir');

    const exotic = buildXlsx([['a']]);
    const central = exotic.lastIndexOf(Buffer.from('PK\x01\x02'));
    exotic.writeUInt16LE(12, central + 10);
    expect(() => readXlsxTable(exotic)).toThrow('Não consegui abrir');
  });

  it('recusa zip64/entradas demais e dados de compressão inválidos', () => {
    const tooMany = buildXlsx([['a']]);
    tooMany.writeUInt16LE(500, tooMany.length - 22 + 10);
    expect(() => readXlsxTable(tooMany)).toThrow('Não consegui abrir');

    const zip64 = buildXlsx([['a']]);
    zip64.writeUInt32LE(0xffffffff, zip64.lastIndexOf(Buffer.from('PK\x01\x02')) + 20);
    expect(() => readXlsxTable(zip64)).toThrow('Não consegui abrir');

    const corrupt = buildXlsx([['a']]);
    const local = corrupt.indexOf(Buffer.from('xl/worksheets/sheet1.xml')) + 'xl/worksheets/sheet1.xml'.length;
    corrupt.fill(0xff, local, local + 6);
    expect(() => readXlsxTable(corrupt)).toThrow('Não consegui abrir');
  });
});
