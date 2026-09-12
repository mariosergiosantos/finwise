// pdf-parse so publica build CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse') as (buffer: Buffer) => Promise<{ text: string; numpages: number }>;
import { Logged } from '../../lib/logger.decorator';
import type { ContextualLogger } from '../../lib/logger';

export interface ExtractedTransaction {
  rawDescription: string;
  rawAmount: number;
  date: string;
  type: 'expense' | 'income';
}

@Logged('InvoiceParser')
export class InvoiceParserService {
  private logger!: ContextualLogger;

  async parse(buffer: Buffer, mimetype: string, filename: string): Promise<ExtractedTransaction[]> {
    const startTime = performance.now();
    const extension = filename.split('.').pop()?.toLowerCase();

    this.logger.debug({ filename, mimetype, extension }, 'Parsing file');

    let transactions: ExtractedTransaction[] = [];
    if (mimetype === 'application/pdf' || extension === 'pdf') {
      transactions = await this.parsePDF(buffer);
    } else if (mimetype === 'text/csv' || mimetype === 'application/csv' || extension === 'csv') {
      transactions = this.parseCSV(buffer.toString('utf-8'));
    } else {
      transactions = this.parseCSV(buffer.toString('utf-8'));
    }

    const durationMs = Math.round(performance.now() - startTime);
    this.logger.info({ filename, count: transactions.length, durationMs }, 'File parsing completed');
    return transactions;
  }

  private async parsePDF(buffer: Buffer): Promise<ExtractedTransaction[]> {
    const data = await pdfParse(buffer);
    return this.extractFromText(data.text);
  }

  private parseCSV(raw: string): ExtractedTransaction[] {
    const lines = raw.split('\n').map((line) => line.trim()).filter((line) => line.length > 0);

    if (lines.length === 0) {
      this.logger.debug('CSV parsing: No lines found in input');
      return [];
    }

    const delimiter = this.detectDelimiter(lines[0]);
    const headers = lines[0].split(delimiter).map((header) => header.toLowerCase().trim().replace(/"/g, ''));

    const dateIdx = this.findColumnIndex(headers, ['data', 'date', 'dt lancamento', 'lançamento']);
    const descIdx = this.findColumnIndex(headers, ['descricao', 'descrição', 'titulo', 'título', 'historico', 'histórico', 'title', 'description', 'estabelecimento']);
    const amountIdx = this.findColumnIndex(headers, ['valor', 'amount', 'value', 'debito', 'crédito', 'credito']);

    this.logger.debug({ dateIdx, descIdx, amountIdx }, 'CSV column indices detected');

    const results: ExtractedTransaction[] = [];

    for (let i = 1; i < lines.length; i++) {
      const columns = this.splitCsvLine(lines[i], delimiter);
      if (columns.length < 2) continue;

      const rawDescription = (descIdx >= 0 ? columns[descIdx] : columns[1] ?? '').replace(/"/g, '').trim();
      const rawAmount = (amountIdx >= 0 ? columns[amountIdx] : columns[columns.length - 1] ?? '0').replace(/"/g, '').trim();
      const rawDate = (dateIdx >= 0 ? columns[dateIdx] : columns[0] ?? '').replace(/"/g, '').trim();

      if (!rawDescription || rawDescription.toLowerCase() === 'descricao' || rawDescription.toLowerCase() === 'descrição') continue;

      const amount = this.parseAmount(rawAmount);
      if (amount === null) continue;

      const date = this.parseDate(rawDate);
      const type: 'expense' | 'income' = amount >= 0 ? 'expense' : 'income';

      results.push({
        rawDescription,
        rawAmount: Math.abs(amount),
        date,
        type,
      });
    }

    return results;
  }

  private extractFromText(text: string): ExtractedTransaction[] {
    const results: ExtractedTransaction[] = [];
    const lines = text.split('\n').map((line) => line.trim()).filter((line) => line.length > 4);

    const pattern1 = /(\d{2}\/\d{2}\/\d{4}|\d{2}\/\d{2})\s+(.+?)\s+([-+]?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2}))/;
    const pattern2 = /(.+?)\s+(\d{2}\/\d{2}(?:\/\d{2,4})?)\s+([-+]?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2}))/;

    for (const line of lines) {
      if (/total|vencimento|pagamento|limite|saldo|fatura|cartao|cartão|nº|numero|agência/i.test(line)) continue;

      let match = line.match(pattern1);
      if (match) {
        const amount = this.parseAmount(match[3]);
        if (amount === null) continue;
        results.push({
          rawDescription: match[2].trim(),
          rawAmount: Math.abs(amount),
          date: this.parseDate(match[1]),
          type: amount < 0 ? 'income' : 'expense',
        });
        continue;
      }

      match = line.match(pattern2);
      if (match) {
        const amount = this.parseAmount(match[3]);
        if (amount === null) continue;
        results.push({
          rawDescription: match[1].trim(),
          rawAmount: Math.abs(amount),
          date: this.parseDate(match[2]),
          type: amount < 0 ? 'income' : 'expense',
        });
      }
    }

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
    } else if (/^-?\d+,\d{1,2}$/.test(clean)) {
      normalized = clean.replace(',', '.');
    } else {
      normalized = clean.replace(',', '.');
    }

    const value = parseFloat(normalized);
    if (isNaN(value)) return null;
    return Math.round(value * 100);
  }

  private parseDate(raw: string): string {
    if (!raw) {
      const defaultDate = new Date().toISOString().split('T')[0];
      this.logger.debug({ raw, defaultDate }, 'Using current date (no raw date provided)');
      return defaultDate;
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      return raw;
    }

    const fullMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (fullMatch) {
      const day = fullMatch[1].padStart(2, '0');
      const month = fullMatch[2].padStart(2, '0');
      let year = fullMatch[3];
      if (year.length === 2) year = `20${year}`;
      return `${year}-${month}-${day}`;
    }

    const shortMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})$/);
    if (shortMatch) {
      const day = shortMatch[1].padStart(2, '0');
      const month = shortMatch[2].padStart(2, '0');
      const year = new Date().getFullYear();
      return `${year}-${month}-${day}`;
    }

    try {
      const parsed = new Date(raw);
      if (!isNaN(parsed.getTime())) {
        return parsed.toISOString().split('T')[0];
      }
    } catch {
      // ignore
    }

    const fallback = new Date().toISOString().split('T')[0];
    this.logger.warn({ raw, fallback }, 'Could not parse date, using fallback (today)');
    return fallback;
  }
}
