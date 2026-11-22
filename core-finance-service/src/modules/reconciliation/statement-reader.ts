/**
 * Leitor do arquivo de fatura usado na conciliacao (.xlsx ou .csv).
 *
 * Diferente do `InvoiceParserService` (que tolera lixo e cai para "hoje" em data invalida), aqui o arquivo e a
 * fonte da verdade: qualquer linha ilegivel vira erro com o numero da linha, nunca um valor adivinhado.
 */
import { readXlsxTable, type Cell } from './xlsx-reader';
import {
  StatementReadError,
  type IgnoredLine,
  type ReadStatementContext,
  type ReadStatementResult,
  type StatementLine,
} from './statement-types';

export { StatementReadError } from './statement-types';
export type { IgnoredLine, ReadStatementContext, ReadStatementResult, StatementLine } from './statement-types';

export const MAX_STATEMENT_BYTES = 5 * 1024 * 1024;
export const MAX_STATEMENT_ROWS = 5000;

// "PAGAMENTO EFETUADO" e o pagamento da fatura; "PAGTO CONTA TITULOS" e uma cobranca no cartao e conta como compra.
/** Linha de resumo do banco (saldo anterior, total, subtotal), nunca um lancamento. Tambem usada pela importacao. */
export const SUMMARY_LINE = /saldo (anterior|restante)|total (da )?fatura|^\s*(sub)?total\b/i;
const NOT_PURCHASE = new RegExp(
  `^\\s*pagamento\\b|^\\s*(pagto|pgto)\\s+(fatura|efetuado|recebido|da fatura)\\b|${SUMMARY_LINE.source}`,
  'i',
);

/** Linhas em que o cabecalho da tabela e procurado: bancos poem blocos de resumo/preambulo acima dele. */
export const HEADER_SEARCH_ROWS = 40;

/** Indice da primeira linha (entre as primeiras `HEADER_SEARCH_ROWS`) que `isHeader` aceita, ou -1. */
export function findHeaderRow<T>(rows: T[], isHeader: (row: T) => boolean): number {
  for (let i = 0; i < Math.min(rows.length, HEADER_SEARCH_ROWS); i += 1) {
    if (isHeader(rows[i])) return i;
  }
  return -1;
}
const DATE_HEADERS = ['data', 'data da compra', 'data compra', 'data lancamento', 'dt lancamento', 'date', 'data de lancamento'];
const DESCRIPTION_HEADERS = ['descricao', 'lancamento', 'estabelecimento', 'historico', 'description', 'titulo', 'detalhes'];
const AMOUNT_HEADERS = ['valor', 'valor r', 'valor brl', 'amount', 'value'];
const DEBIT_HEADERS = ['debito', 'valor debito', 'compra'];
const CREDIT_HEADERS = ['credito', 'valor credito', 'estorno'];
const INSTALLMENT_HEADERS = ['parcelamento', 'parcela', 'parcelas'];
const CARD_HEADERS = ['numero do cartao', 'cartao', 'final do cartao', 'final cartao'];

export function normalizeHeader(header: Cell | undefined): string {
  return String(header ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/r\$/g, 'r')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decode(buffer: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '');
  } catch {
    // Exportacoes de banco costumam vir em Windows-1252.
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

function detectDelimiter(firstLines: string[]): string {
  let best = ';';
  let bestCount = -1;
  for (const candidate of [';', '\t', ',']) {
    const count = firstLines.reduce((sum, line) => sum + (line.split(candidate).length - 1), 0);
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

/** CSV com aspas (RFC 4180): o delimitador e quebras de linha dentro de aspas fazem parte do campo. */
function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') inQuotes = true;
    else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

/** "1.234,56", "1234.56", "-45,90", "(45,90)", "R$ 45,90", "45,90-". Devolve centavos com sinal ou null se ilegivel. */
export function parseAmountToCents(raw: Cell): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(raw * 100) : null;

  let value = raw.replace(/r\$/gi, '').replace(/\s/g, '');
  if (value === '') return null;

  let negative = false;
  if (/^\(.*\)$/.test(value)) {
    negative = true;
    value = value.slice(1, -1);
  }
  if (value.startsWith('-')) {
    negative = !negative;
    value = value.slice(1);
  } else if (value.endsWith('-')) {
    negative = !negative;
    value = value.slice(0, -1);
  }
  if (value.startsWith('+')) value = value.slice(1);

  const lastComma = value.lastIndexOf(',');
  const lastDot = value.lastIndexOf('.');
  let integerPart: string;
  let decimalPart = '';

  if (lastComma >= 0 && lastDot >= 0) {
    const decimalSeparator = lastComma > lastDot ? ',' : '.';
    const at = value.lastIndexOf(decimalSeparator);
    integerPart = value.slice(0, at).replace(/[.,]/g, '');
    decimalPart = value.slice(at + 1);
  } else if (lastComma >= 0) {
    integerPart = value.slice(0, lastComma).replace(/\./g, '');
    decimalPart = value.slice(lastComma + 1);
  } else if (lastDot >= 0) {
    const after = value.slice(lastDot + 1);
    const isThousands = /^\d{1,3}(\.\d{3})+$/.test(value) && after.length === 3;
    integerPart = isThousands ? value.replace(/\./g, '') : value.slice(0, lastDot);
    decimalPart = isThousands ? '' : after;
  } else {
    integerPart = value;
  }

  if (!/^\d+$/.test(integerPart || '0') || !/^\d{0,2}$/.test(decimalPart)) return null;

  const cents = Number(integerPart || '0') * 100 + Number(decimalPart.padEnd(2, '0') || '0');
  return negative ? -cents : cents;
}

function isRealDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Serial de data do Excel (dias desde 30/12/1899). Aceita so uma faixa plausivel (2000 a 2100). */
function excelSerialToDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 36526 || serial > 73415) return null;
  const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** dd/mm/aaaa, dd/mm/aa, aaaa-mm-dd, serial do Excel ou dd/mm (ano deduzido do vencimento). Nunca devolve "hoje". */
export function parseStatementDate(raw: Cell, context?: ReadStatementContext): string | null {
  if (typeof raw === 'number') return excelSerialToDate(raw);

  const value = raw.trim();

  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(value);
  if (iso) {
    const [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
    return isRealDate(year, month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
  }

  const br = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(value);
  if (!br) return null;

  const day = Number(br[1]);
  const month = Number(br[2]);
  let year: number;
  if (br[3]) {
    year = br[3].length === 2 ? 2000 + Number(br[3]) : Number(br[3]);
  } else if (context) {
    // Sem ano: a compra e do mes do vencimento ou de um mes anterior, nunca de um posterior.
    year = month > context.dueMonth ? context.dueYear - 1 : context.dueYear;
  } else {
    return null;
  }

  return isRealDate(year, month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
}

/** "SAMSUNG NO ITAU 13/21" ou "Parcela 13 de 21" -> 13 de 21. So aceita parcela coerente (n <= total, total >= 2). */
export function parseInstallment(text: string): { number: number; total: number } | null {
  const trimmed = text.trim();
  const match = /(\d{1,2})\s*de\s*(\d{1,2})\s*$/i.exec(trimmed) ?? /(?:^|[^\d/])(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(trimmed);
  if (!match) return null;

  const number = Number(match[1]);
  const total = Number(match[2]);
  return total >= 2 && number >= 1 && number <= total ? { number, total } : null;
}

function findColumn(headers: string[], names: string[]): number {
  const exact = headers.findIndex((header) => names.includes(header));
  if (exact >= 0) return exact;
  return headers.findIndex((header) => names.some((name) => header.startsWith(`${name} `)));
}

interface ColumnMap {
  date: number;
  description: number;
  amount: number;
  debit: number;
  credit: number;
  installment: number;
  card: number;
}

function detectColumns(headers: string[]): ColumnMap | null {
  const date = findColumn(headers, DATE_HEADERS);
  const description = findColumn(headers, DESCRIPTION_HEADERS);
  const amount = findColumn(headers, AMOUNT_HEADERS);
  const debit = findColumn(headers, DEBIT_HEADERS);
  const credit = findColumn(headers, CREDIT_HEADERS);

  if (date < 0 || description < 0) return null;
  if (amount < 0 && (debit < 0 || credit < 0)) return null;

  return {
    date,
    description,
    amount,
    debit,
    credit,
    installment: findColumn(headers, INSTALLMENT_HEADERS),
    card: findColumn(headers, CARD_HEADERS),
  };
}

function loadRows(buffer: Buffer, filename: string): Cell[][] {
  const extension = filename.split('.').pop()?.toLowerCase();

  if (extension === 'xlsx') return readXlsxTable(buffer);
  if (extension === 'xls') {
    throw new StatementReadError('O formato .xls (Excel antigo) não é lido. Salve o arquivo como .xlsx ou CSV e envie de novo.');
  }
  if (extension === 'pdf') {
    throw new StatementReadError('A conciliação lê Excel (.xlsx) ou CSV. Baixe a fatura nesse formato no site ou app do banco.');
  }

  const text = decode(buffer);
  return parseCsvRows(text, detectDelimiter(text.split(/\r?\n/).slice(0, 30)));
}

/** Total e vencimento do bloco de resumo acima da tabela ("Valor" / "Vencimento" e a linha logo abaixo). */
function readSummary(rows: Cell[][], headerIndex: number, context?: ReadStatementContext) {
  for (let i = 0; i < headerIndex; i += 1) {
    const headers = rows[i].map(normalizeHeader);
    const valueColumn = headers.indexOf('valor');
    const dueColumn = headers.indexOf('vencimento');
    if (valueColumn < 0 || dueColumn < 0) continue;

    for (let j = i + 1; j <= Math.min(i + 3, headerIndex - 1); j += 1) {
      const value = rows[j][valueColumn];
      const due = rows[j][dueColumn];
      if (value === undefined || value === '' || due === undefined || due === '') continue;

      const total = parseAmountToCents(value);
      const dueDate = parseStatementDate(due, context);
      if (total !== null && dueDate) return { declaredTotalCents: total, dueDate };
    }
  }
  return { declaredTotalCents: null, dueDate: null };
}

export function readStatement(buffer: Buffer, filename: string, context?: ReadStatementContext): ReadStatementResult {
  if (buffer.length === 0) throw new StatementReadError('O arquivo está vazio.');
  if (buffer.length > MAX_STATEMENT_BYTES) {
    throw new StatementReadError('O arquivo é maior que 5 MB. Envie só a fatura do cartão.');
  }

  const rows = loadRows(buffer, filename);
  if (rows.length > MAX_STATEMENT_ROWS + 60) {
    throw new StatementReadError(`O arquivo tem linhas demais (máximo ${MAX_STATEMENT_ROWS}).`);
  }

  // O cabecalho pode vir depois de blocos de resumo do banco: procura nas primeiras linhas.
  const headerIndex = findHeaderRow(rows, (row) => detectColumns(row.map(normalizeHeader)) !== null);
  const columns = headerIndex >= 0 ? detectColumns(rows[headerIndex].map(normalizeHeader)) : null;
  if (!columns || headerIndex < 0) {
    throw new StatementReadError(
      'Não encontrei o cabeçalho das colunas (data, descrição e valor). Confira se o arquivo é a fatura do cartão.',
    );
  }

  const summary = readSummary(rows, headerIndex, context);
  // Datas sem ano (CSV) usam o vencimento do proprio arquivo quando o usuario nao informou outro.
  const effectiveContext =
    context ?? (summary.dueDate ? { dueYear: Number(summary.dueDate.slice(0, 4)), dueMonth: Number(summary.dueDate.slice(5, 7)) } : undefined);

  const lines: StatementLine[] = [];
  const ignored: IgnoredLine[] = [];

  for (let i = headerIndex + 1; i < rows.length; i += 1) {
    const row = rows[i];
    const lineNumber = i + 1;
    const cell = (index: number): Cell => (index >= 0 ? row[index] ?? '' : '');
    const text = (index: number) => String(cell(index)).trim();

    if (row.every((value) => String(value).trim() === '')) {
      // A tabela termina na primeira linha em branco depois dos lancamentos (o que vem depois e rodape do banco).
      if (lines.length > 0) break;
      continue;
    }

    const description = text(columns.description);
    const rawDate = cell(columns.date);
    const dateIsEmpty = String(rawDate).trim() === '';

    if (NOT_PURCHASE.test(description) || (description === '' && /^(sub)?total\b/i.test(text(columns.installment)))) {
      if (description !== '') ignored.push({ line: lineNumber, description, reason: 'Não é compra (pagamento ou total da fatura).' });
      continue;
    }
    // Linhas de rodape (subtotal, avisos): sem data e sem descricao de compra.
    if (dateIsEmpty && description === '') continue;
    if (dateIsEmpty) continue;
    if (description === '') throw new StatementReadError('descrição vazia.', lineNumber);

    const date = parseStatementDate(rawDate, effectiveContext);
    if (!date) throw new StatementReadError(`data inválida ("${String(rawDate)}").`, lineNumber);

    const signedCents = readAmount(row, columns, lineNumber);
    const installment = parseInstallment(text(columns.installment)) ?? parseInstallment(description);

    lines.push({
      line: lineNumber,
      date,
      description,
      signedCents,
      installmentNumber: installment?.number ?? null,
      installmentsTotal: installment?.total ?? null,
      cardLast4: /(\d{4})\D*$/.exec(text(columns.card))?.[1] ?? null,
    });
  }

  if (lines.length === 0) throw new StatementReadError('Nenhuma compra encontrada no arquivo.');
  if (lines.length > MAX_STATEMENT_ROWS) {
    throw new StatementReadError(`O arquivo tem linhas demais (máximo ${MAX_STATEMENT_ROWS}).`);
  }

  return { lines, ignored, ...summary };
}

function readAmount(row: Cell[], columns: ColumnMap, lineNumber: number): number {
  if (columns.amount >= 0) {
    const raw = row[columns.amount] ?? '';
    const cents = parseAmountToCents(raw);
    if (cents === null) throw new StatementReadError(`valor inválido ("${String(raw)}").`, lineNumber);
    return cents;
  }

  // Colunas separadas de debito e credito: credito vira valor negativo (convencao "compra positiva").
  const debitRaw = row[columns.debit] ?? '';
  const creditRaw = row[columns.credit] ?? '';
  const debit = String(debitRaw).trim() === '' ? 0 : parseAmountToCents(debitRaw);
  const credit = String(creditRaw).trim() === '' ? 0 : parseAmountToCents(creditRaw);
  if (debit === null || credit === null) throw new StatementReadError('valor inválido.', lineNumber);
  if (debit === 0 && credit === 0) throw new StatementReadError('linha sem valor.', lineNumber);
  return Math.abs(debit) - Math.abs(credit);
}
