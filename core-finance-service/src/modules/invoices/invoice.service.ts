import { getInternalUserConsent } from '../../lib/auth-service.client';
import { prisma } from '../../lib/prisma';
import { CategoryService } from '../categories/category.service';
import { transactionCategorizer } from '../categorization/transaction-categorizer';
import { InvoiceParserService, type ParseOptions } from './invoice.parser.service';
import type { InvoiceParseFields } from './invoice.schema';

export interface ParsedTransaction {
  description: string;
  amount: number;
  date: string;
  type: string;
  categoryId: string | null;
  subCategoryId: string | null;
  category: string | null | undefined;
  subCategory: string | null | undefined;
  confidence: number;
  /** `ai`/`rule`: sugestao ainda nao confirmada pelo usuario. */
  categorySource: 'ai' | 'rule' | null;
  status: 'review';
}

export interface InvoiceParseResult {
  fileName: string;
  totalFound: number;
  transactions: ParsedTransaction[];
}

export type InvoiceParseOutcome =
  | InvoiceParseResult
  | { parseError: true; message: string }
  | { noTransactions: true }
  | { tooManyRows: true; found: number; max: number }
  | { accountNotFound: true };

/**
 * Teto de linhas por arquivo (IMP-07): cada linha pode ir a categorizacao por IA, entao um arquivo
 * sem teto vira custo sem limite. Um extrato de varios meses de cartao tem poucas centenas de linhas.
 */
export const MAX_INVOICE_ROWS = 1000;

export class InvoiceService {
  private readonly parserService = new InvoiceParserService();
  private readonly categoryService = new CategoryService();

  async checkAiConsent(userId: string): Promise<boolean> {
    const consent = await getInternalUserConsent(userId);
    return consent?.aiProcessing !== false;
  }

  async parseInvoice(
    userId: string,
    fileBuffer: Buffer,
    mimetype: string,
    filename: string,
    fields: InvoiceParseFields = {},
  ): Promise<InvoiceParseOutcome> {
    const options: ParseOptions = {};
    // Mes/ano de referencia da fatura: dao o ano das datas `dd/mm` sem ano.
    if (fields.referenceMonth && fields.referenceYear) {
      options.referenceMonth = fields.referenceMonth;
      options.referenceYear = fields.referenceYear;
    }
    if (fields.accountId) {
      // O tipo da conta decide o sinal (extrato de conta x fatura de cartao); so vale conta do proprio usuario.
      const account = await prisma.account.findFirst({ where: { id: fields.accountId, userId }, select: { type: true } });
      if (!account) return { accountNotFound: true };
      options.accountKind = account.type === 'credit_card' ? 'card' : 'account';
    }

    let extractedTransactions;
    try {
      extractedTransactions = await this.parserService.parse(fileBuffer, mimetype, filename, options);
    } catch (error: any) {
      return { parseError: true, message: error?.message ?? 'Parse error' };
    }

    if (extractedTransactions.length === 0) {
      return { noTransactions: true };
    }

    if (extractedTransactions.length > MAX_INVOICE_ROWS) {
      return { tooManyRows: true, found: extractedTransactions.length, max: MAX_INVOICE_ROWS };
    }

    const categoriesToUse = await this.categoryService.findAllForCategorization(userId);

    const outputs = await transactionCategorizer.categorize(
      userId,
      extractedTransactions.map((transaction) => ({
        description: transaction.rawDescription,
        amount: transaction.rawAmount,
        type: transaction.type,
        date: transaction.date,
      })),
      categoriesToUse,
    );

    const transactions: ParsedTransaction[] = extractedTransactions.map((transaction, index) => {
      const result = outputs[index];

      return {
        description: transaction.rawDescription,
        amount: transaction.rawAmount / 100,
        date: transaction.date ?? new Date().toISOString().split('T')[0],
        type: transaction.type ?? 'expense',
        categoryId: result.categoryId ?? null,
        subCategoryId: result.subCategoryId ?? null,
        category: result.categoryName,
        subCategory: result.subCategoryName,
        confidence: result.confidence,
        categorySource: result.source,
        status: 'review',
      };
    });

    return { fileName: filename, totalFound: transactions.length, transactions };
  }
}

export const invoiceService = new InvoiceService();
