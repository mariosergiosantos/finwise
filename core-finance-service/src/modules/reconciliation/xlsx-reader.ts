/**
 * Leitura minima de .xlsx (primeira aba) sem dependencia externa.
 *
 * Um .xlsx e um zip de XMLs: so precisamos do diretorio central do zip, de `zlib` (nativo) e de um XML bem
 * regular (workbook, sharedStrings, sheet). Celulas numericas voltam como numero (datas chegam como serial do Excel);
 * o resto, como texto. Entrada nao confiavel: limites de entradas, de tamanho descomprimido e de linhas.
 */
import { inflateRawSync } from 'node:zlib';
import { StatementReadError } from './statement-types';

export type Cell = string | number;

const MAX_ENTRIES = 300;
const MAX_ENTRY_BYTES = 30 * 1024 * 1024;
const MAX_SHEET_ROWS = 20000;
const MAX_COLUMNS = 200;

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

const invalid = () => new StatementReadError('Não consegui abrir o arquivo do Excel. Confira se é um .xlsx válido.');

function readZipEntries(buffer: Buffer): Map<string, () => Buffer> {
  const searchFrom = Math.max(0, buffer.length - 65557);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= searchFrom; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw invalid();

  const total = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  if (total > MAX_ENTRIES || total === 0xffff || offset === 0xffffffff) throw invalid();

  const entries = new Map<string, () => Buffer>();
  for (let i = 0; i < total; i += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== CENTRAL_SIGNATURE) throw invalid();

    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;

    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) throw invalid();

    entries.set(name, () => {
      if (uncompressedSize > MAX_ENTRY_BYTES) throw invalid();
      if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) throw invalid();

      const start = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28);
      const data = buffer.subarray(start, start + compressedSize);
      if (data.length !== compressedSize) throw invalid();

      if (method === 0) return data;
      if (method !== 8) throw invalid();
      try {
        return inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES });
      } catch {
        throw invalid();
      }
    });
  }
  return entries;
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, entity: string) => {
    switch (entity) {
      case 'amp': return '&';
      case 'lt': return '<';
      case 'gt': return '>';
      case 'quot': return '"';
      case 'apos': return "'";
      default: {
        const code = entity[1] === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      }
    }
  });
}

function textOf(xml: string): string {
  return decodeEntities([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((match) => match[1]).join(''));
}

function attribute(tag: string, name: string): string | undefined {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
}

function columnIndex(reference: string): number {
  const letters = /^[A-Z]+/.exec(reference)?.[0] ?? '';
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function firstSheetPath(entries: Map<string, () => Buffer>): string {
  const workbook = entries.get('xl/workbook.xml')?.().toString('utf8');
  const relationships = entries.get('xl/_rels/workbook.xml.rels')?.().toString('utf8');
  const relationshipId = workbook ? /<sheet\s[^>]*r:id="([^"]+)"/.exec(workbook)?.[1] : undefined;

  if (relationships && relationshipId) {
    for (const match of relationships.matchAll(/<Relationship\s[^>]*>/g)) {
      if (attribute(match[0], 'Id') === relationshipId) {
        const target = attribute(match[0], 'Target');
        if (target) return target.startsWith('/') ? target.slice(1) : `xl/${target}`;
      }
    }
  }
  return 'xl/worksheets/sheet1.xml';
}

/** Linhas da primeira aba. O indice no array e o numero da linha no Excel menos 1 (linhas vazias vem como []). */
export function readXlsxTable(buffer: Buffer): Cell[][] {
  const entries = readZipEntries(buffer);

  const sheet = entries.get(firstSheetPath(entries))?.().toString('utf8');
  if (!sheet) throw invalid();

  const sharedXml = entries.get('xl/sharedStrings.xml')?.().toString('utf8') ?? '';
  const shared = [...sharedXml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((match) => textOf(match[1]));

  const rows: Cell[][] = [];

  for (const rowMatch of sheet.matchAll(/<row\s([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowNumber = Number(attribute(` ${rowMatch[1]}`, 'r'));
    if (!Number.isInteger(rowNumber) || rowNumber < 1 || rowNumber > MAX_SHEET_ROWS) throw invalid();

    const cells: Cell[] = [];
    for (const cellMatch of (rowMatch[2] ?? '').matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = ` ${cellMatch[1]}`;
      const column = columnIndex(attribute(tag, 'r') ?? '');
      if (column < 0 || column >= MAX_COLUMNS) continue;

      const type = attribute(tag, 't');
      const inner = cellMatch[2] ?? '';
      const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];

      let value: Cell | undefined;
      if (type === 'inlineStr') value = textOf(inner);
      else if (raw === undefined) value = undefined;
      else if (type === 's') value = shared[Number(raw)] ?? '';
      else if (type === 'str') value = decodeEntities(raw);
      else if (type === 'b' || type === 'e') value = decodeEntities(raw);
      else value = Number.isFinite(Number(raw)) ? Number(raw) : decodeEntities(raw);

      if (value !== undefined) {
        while (cells.length < column) cells.push('');
        cells[column] = value;
      }
    }

    while (rows.length < rowNumber - 1) rows.push([]);
    rows[rowNumber - 1] = cells;
  }

  if (rows.length === 0) throw invalid();
  return rows;
}
