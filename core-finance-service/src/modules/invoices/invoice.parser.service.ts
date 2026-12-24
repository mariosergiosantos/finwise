// pdf-parse so publica build CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse') as (buffer: Buffer) => Promise<{ text: string; numpages: number }>;
import { Logged } from '../../lib/logger.decorator';
import type { ContextualLogger } from '../../lib/logger';
import { findHeaderRow, normalizeHeader, SUMMARY_LINE } from '../reconciliation/statement-reader';
import { normalizeCalendarDateTime } from '../../lib/calendar-date-time';

// Candidatos ja normalizados (sem acento, minusculas), comparados por "contem".
const DATE_HEADERS = ['data', 'date', 'dt lancamento', 'lancamento'];
const DESCRIPTION_HEADERS = ['descricao', 'titulo', 'historico', 'title', 'description', 'estabelecimento'];
const AMOUNT_HEADERS = ['valor', 'amount', 'value'];
const DEBIT_HEADERS = ['debito', 'debit'];
const CREDIT_HEADERS = ['credito', 'credit'];
const BALANCE_HEADERS = ['saldo', 'balance'];

export interface ExtractedTransaction {
  rawDescription: string;
  rawAmount: number;
  /** `YYYY-MM-DD` (so o dia) ou `YYYY-MM-DDTHH:mm:ss` (hora de Brasilia) */
  date: string;
  type: 'expense' | 'income';
}

/**
 * `card` (padrao, tambem sem conta informada): convencao de fatura, valor positivo e compra (despesa).
 * `account`: extrato de conta corrente/poupanca, valor negativo e saida (despesa) e positivo e entrada.
 */
export type AccountKind = 'card' | 'account';

export interface ParseOptions {
  accountKind?: AccountKind;
  /** Mes (1-12) e ano da fatura/extrato: dao o ano das datas `dd/mm` sem ano. */
  referenceMonth?: number;
  referenceYear?: number;
}

/** YYYY-MM-DD que existe no calendario (UTC, sem fuso). */
function isCalendarDate(ymd: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

@Logged('InvoiceParser')
export class InvoiceParserService {
  private logger!: ContextualLogger;

  async parse(buffer: Buffer, mimetype: string, filename: string, options: ParseOptions = {}): Promise<ExtractedTransaction[]> {
    const startTime = performance.now();
    const extension = filename.split('.').pop()?.toLowerCase();

    this.logger.debug({ filename, mimetype, extension, accountKind: options.accountKind }, 'Parsing file');

    let transactions: ExtractedTransaction[] = [];
    if (mimetype === 'application/pdf' || extension === 'pdf') {
      transactions = await this.parsePDF(buffer, options);
    } else {
      transactions = this.parseCSV(buffer.toString('utf-8'), options);
    }

    const durationMs = Math.round(performance.now() - startTime);
    this.logger.info({ filename, count: transactions.length, durationMs }, 'File parsing completed');
    return transactions;
  }

  private async parsePDF(buffer: Buffer, options: ParseOptions = {}): Promise<ExtractedTransaction[]> {
    const data = await pdfParse(buffer);
    return this.extractFromText(data.text, options);
  }

  /** Tipo de um valor com sinal, conforme a convencao da conta (ver `AccountKind`). */
  private typeOfSigned(cents: number, options: ParseOptions): 'expense' | 'income' {
    if (options.accountKind === 'account') return cents < 0 ? 'expense' : 'income';
    return cents < 0 ? 'income' : 'expense';
  }

  private parseCSV(raw: string, options: ParseOptions = {}): ExtractedTransaction[] {
    const lines = raw.split('\n').map((line) => line.trim()).filter((line) => line.length > 0);

    if (lines.length === 0) {
      this.logger.debug('CSV parsing: No lines found in input');
      return [];
    }

    // Sem acento e sem pontuacao: "Débito (R$)" vira "debito r" e casa com "debito".
    const headersOf = (line: string) =>
      line.split(this.detectDelimiter(line)).map((header) => normalizeHeader(header.replace(/"/g, '')));
    // O cabecalho pode vir depois de um preambulo do banco ("Extrato de: Agencia ... Conta ..."); sem nenhum
    // reconhecivel, a primeira linha vale como cabecalho (colunas por posicao).
    const found = findHeaderRow(lines, (line) => {
      const candidate = headersOf(line);
      return this.findColumnIndex(candidate, DATE_HEADERS) >= 0
        && this.findColumnIndex(candidate, DESCRIPTION_HEADERS) >= 0
        && [AMOUNT_HEADERS, DEBIT_HEADERS, CREDIT_HEADERS].some((names) => this.findColumnIndex(candidate, names) >= 0);
    });
    const headerIndex = found >= 0 ? found : 0;
    const delimiter = this.detectDelimiter(lines[headerIndex]);
    const headers = headersOf(lines[headerIndex]);
    // A coluna de saldo nunca e valor de lancamento ("Saldo (R$)" do extrato).
    const movementHeaders = headers.map((header) => (BALANCE_HEADERS.some((candidate) => header.includes(candidate)) ? '' : header));

    const dateIdx = this.findColumnIndex(headers, DATE_HEADERS);
    const descIdx = this.findColumnIndex(headers, DESCRIPTION_HEADERS);
    const debitIdx = this.findColumnIndex(movementHeaders, DEBIT_HEADERS);
    const creditIdx = this.findColumnIndex(movementHeaders, CREDIT_HEADERS);
    const twoColumns = debitIdx >= 0 && creditIdx >= 0 && debitIdx !== creditIdx;
    let amountIdx = this.findColumnIndex(movementHeaders, AMOUNT_HEADERS);
    // Sem coluna "valor", uma coluna so de debito ou de credito: o nome da coluna decide o tipo, nao o sinal.
    // Vale tambem para "Valor Débito" sozinho.
    if (amountIdx < 0) amountIdx = debitIdx >= 0 ? debitIdx : creditIdx;
    let singleColumnType: 'expense' | 'income' | null = null;
    if (!twoColumns && amountIdx >= 0 && amountIdx === debitIdx) singleColumnType = 'expense';
    if (!twoColumns && amountIdx >= 0 && amountIdx === creditIdx) singleColumnType = 'income';

    this.logger.debug({ dateIdx, descIdx, amountIdx, debitIdx, creditIdx, twoColumns }, 'CSV column indices detected');

    const results: ExtractedTransaction[] = [];
    let discarded = 0;

    for (let i = headerIndex + 1; i < lines.length; i++) {
      const columns = this.splitCsvLine(lines[i], delimiter);
      if (columns.length < 2) continue;

      const cell = (index: number) => (columns[index] ?? '').replace(/"/g, '').trim();
      const rawDescription = descIdx >= 0 ? cell(descIdx) : cell(1);
      const rawDate = dateIdx >= 0 ? cell(dateIdx) : cell(0);

      const normalizedDescription = normalizeHeader(rawDescription);
      if (!rawDescription || normalizedDescription === 'descricao') continue;
      // Saldo anterior, total e subtotal do banco nao sao lancamentos (o pagamento da fatura e: o hub decide).
      if (SUMMARY_LINE.test(rawDescription) || SUMMARY_LINE.test(rawDate)) continue;

      const movements: Array<{ cents: number; type: 'expense' | 'income' }> = [];
      if (twoColumns) {
        // Layout de extrato com duas colunas: debito e saida (despesa), credito e entrada (receita).
        const credit = this.parseAmount(cell(creditIdx));
        const debit = this.parseAmount(cell(debitIdx));
        if (credit) movements.push({ cents: Math.abs(credit), type: 'income' });
        if (debit) movements.push({ cents: Math.abs(debit), type: 'expense' });
      } else {
        const amount = this.parseAmount(amountIdx >= 0 ? cell(amountIdx) : cell(columns.length - 1));
        if (amount === null) continue;
        movements.push({ cents: Math.abs(amount), type: singleColumnType ?? this.typeOfSigned(amount, options) });
      }
      if (movements.length === 0) continue;

      const date = this.parseDate(rawDate, options);
      if (date === null) {
        discarded += 1;
        continue;
      }
      for (const movement of movements) {
        results.push({ rawDescription, rawAmount: movement.cents, date, type: movement.type });
      }
    }

    this.warnDiscarded(discarded);
    return results;
  }

  /** Linhas com data que nao existe ficam de fora (o lote com data invalida seria recusado no bulk); so a contagem vai ao log. */
  private warnDiscarded(discarded: number): void {
    if (discarded > 0) this.logger.warn({ discarded }, 'Linhas com data inexistente descartadas na importacao');
  }

  private extractFromText(text: string, options: ParseOptions = {}): ExtractedTransaction[] {
    const results: ExtractedTransaction[] = [];
    let discarded = 0;
    const lines = text.split('\n').map((line) => line.trim()).filter((line) => line.length > 4);

    const pattern1 = /((?:\d{2}\/\d{2}\/\d{4}|\d{2}\/\d{2})(?:\s+\d{2}:\d{2}(?::\d{2})?)?)\s+(.+?)\s+([-+]?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2}))/;
    const pattern2 = /(.+?)\s+((?:\d{2}\/\d{2}(?:\/\d{2,4})?)(?:\s+\d{2}:\d{2}(?::\d{2})?)?)\s+([-+]?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2}))/;

    for (const line of lines) {
      if (/total|vencimento|pagamento|limite|saldo|fatura|cartao|cartão|nº|numero|agência/i.test(line)) continue;

      let match = line.match(pattern1);
      if (match) {
        const amount = this.parseAmount(match[3]);
        if (amount === null) continue;
        const date = this.parseDate(match[1], options);
        if (date === null) {
          discarded += 1;
          continue;
        }
        results.push({
          rawDescription: match[2].trim(),
          rawAmount: Math.abs(amount),
          date,
          type: this.typeOfSigned(amount, options),
        });
        continue;
      }

      match = line.match(pattern2);
      if (match) {
        const amount = this.parseAmount(match[3]);
        if (amount === null) continue;
        const date = this.parseDate(match[2], options);
        if (date === null) {
          discarded += 1;
          continue;
        }
        results.push({
          rawDescription: match[1].trim(),
          rawAmount: Math.abs(amount),
          date,
          type: this.typeOfSigned(amount, options),
        });
      }
    }

    this.warnDiscarded(discarded);
    return results;
  }

  private detectDelimiter(headerLine: string): string {
    if (headerLine.includes(';')) return ';';
    if (headerLine.includes('\t')) return '\t';
    return ',';
  }

  private findColumnIndex(headers: string[], candidates: string[]): number {
    for (const candidate of candidates) {
      const idx = headers.findIndex((header) => header.includes(candidate));
      if (idx >= 0) return idx;
    }
    return -1;
  }

  private splitCsvLine(line: string, delimiter: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (const char of line) {
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === delimiter && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += char;
      }
    }

    result.push(current);
    return result;
  }

  private parseAmount(raw: string): number | null {
    if (!raw || raw.trim() === '') return null;
    const clean = raw.replace(/[R$\s]/g, '').trim();
    if (!clean || clean === '-' || clean === '+') return null;

    let normalized: string;
    if (/^-?\d{1,3}(\.\d{3})*,\d{2}$/.test(clean)) {
      normalized = clean.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d{1,3}(,\d{3})*\.\d{2}$/.test(clean)) {
      normalized = clean.replace(/,/g, '');
    } else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(clean) || /^-?[1-9]\d{0,2}(,\d{3})+$/.test(clean)) {
      // Milhar sem centavos: "1.500" (pt-BR) ou "1,500" (en-US) e 1500, nunca 1,50. Grupo de 3 digitos depois do
      // separador e o que distingue de "1.50"/"10.5" (ponto decimal), que seguem no ramo de baixo.
      // "1,500" e ambiguo (em pt-BR seria 1,5 com tres casas): resolvido a favor do milhar, porque valor monetario
      // com tres casas decimais nao aparece em extrato nem fatura, e "1,50"/"1,5" continuam decimais.
      normalized = clean.replace(/[.,]/g, '');
    } else if (/^-?\d+,\d{1,2}$/.test(clean)) {
      normalized = clean.replace(',', '.');
    } else {
      normalized = clean.replace(',', '.');
    }

    const value = parseFloat(normalized);
    if (isNaN(value)) return null;
    return Math.round(value * 100);
  }

  /**
   * `dd/mm` sem ano: o ano vem da referencia (mes depois do de referencia e do ano anterior, ex.: compra de dezembro
   * na fatura de janeiro); sem referencia, o ano corrente. Lancamento importado nunca fica no futuro: se cair depois
   * de hoje, volta um ano.
   */
  private shortDate(day: number, month: number, options: ParseOptions): string {
    // "Hoje" em UTC: so serve para barrar data futura. Perto da meia-noite UTC difere do dia local em no maximo um
    // dia (Brasil e UTC-3 a UTC-5); o pior caso e aceitar uma compra datada de "amanha" no fuso local por algumas
    // horas, nunca jogar para o ano anterior uma compra de hoje. As datas geradas sao YYYY-MM-DD sem fuso.
    const today = new Date().toISOString().split('T')[0];
    let year = Number(today.slice(0, 4));
    if (options.referenceYear && options.referenceMonth) {
      year = month > options.referenceMonth ? options.referenceYear - 1 : options.referenceYear;
    }
    const format = (y: number) => `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return format(year) > today ? format(year - 1) : format(year);
  }

  /** `null` quando a data nao existe no calendario (31/02, 29/02 fora de ano bissexto, mes 13 de formato americano). */
  private parseDate(raw: string, options: ParseOptions = {}): string | null {
    if (!raw) {
      const defaultDate = new Date().toISOString().split('T')[0];
      this.logger.debug({ raw, defaultDate }, 'Using current date (no raw date provided)');
      return defaultDate;
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      return isCalendarDate(raw) ? raw : null;
    }

    // Data e hora (ISO ou dd/mm/aaaa hh:mm): a hora extraida do arquivo e guardada junto.
    const time = /^\d{4}-\d{2}-\d{2}[T ]\d{1,2}:\d{2}(?::\d{2})?$/.test(raw)
      ? normalizeCalendarDateTime(raw)
      : this.parseDateTimeWithTime(raw);
    if (time !== undefined) return time;

    const fullMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (fullMatch) {
      const day = fullMatch[1].padStart(2, '0');
      const month = fullMatch[2].padStart(2, '0');
      let year = fullMatch[3];
      if (year.length === 2) year = `20${year}`;
      const ymd = `${year}-${month}-${day}`;
      return isCalendarDate(ymd) ? ymd : null;
    }

    const shortMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})$/);
    if (shortMatch) {
      const ymd = this.shortDate(Number(shortMatch[1]), Number(shortMatch[2]), options);
      return isCalendarDate(ymd) ? ymd : null;
    }

    try {
      const parsed = new Date(raw);
      if (!isNaN(parsed.getTime())) {
        // Com horario, o instante vira o relogio de Brasilia (sem horario, o dia ja foi tratado acima).
        const withTime = /\d{1,2}:\d{2}/.test(raw) ? normalizeCalendarDateTime(parsed.toISOString()) : null;
        return withTime ?? parsed.toISOString().split('T')[0];
      }
    } catch {
      // ignore
    }

    const fallback = new Date().toISOString().split('T')[0];
    this.logger.warn({ raw, fallback }, 'Could not parse date, using fallback (today)');
    return fallback;
  }

  /**
   * `dd/mm/aaaa hh:mm[:ss]` (tambem com `-` e ano de 2 digitos). `undefined` quando o texto nao e
   * data com hora; `null` quando e data com hora mas nao existe no calendario.
   */
  private parseDateTimeWithTime(raw: string): string | null | undefined {
    const match = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!match) return undefined;
    const day = match[1].padStart(2, '0');
    const month = match[2].padStart(2, '0');
    const year = match[3].length === 2 ? `20${match[3]}` : match[3];
    const ymd = `${year}-${month}-${day}`;
    if (!isCalendarDate(ymd)) return null;
    return normalizeCalendarDateTime(`${ymd}T${match[4].padStart(2, '0')}:${match[5]}:${match[6] ?? '00'}`);
  }
}
