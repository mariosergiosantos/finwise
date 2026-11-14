import { getInternalUserConsent } from '../../lib/auth-service.client';
import { CategoryService } from '../categories/category.service';
import { transactionCategorizer } from '../categorization/transaction-categorizer';
import { InvoiceParserService } from './invoice.parser.service';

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
  | { noTransactions: true };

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
  ): Promise<InvoiceParseOutcome> {
    let extractedTransactions;
    try {
      extractedTransactions = await this.parserService.parse(fileBuffer, mimetype, filename);
    } catch (error: any) {
      return { parseError: true, message: error?.message ?? 'Parse error' };
    }

    if (extractedTransactions.length === 0) {
      return { noTransactions: true };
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
