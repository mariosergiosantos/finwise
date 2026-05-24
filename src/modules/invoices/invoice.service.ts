import { getInternalUserConsent } from '../../lib/auth-service.client';
import { CategoryService } from '../categories/category.service';
import { TransactionAIService } from '../transactions/transactions.ai.service';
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
  status: 'review';
  account: 'Importado';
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
  private readonly aiService = new TransactionAIService();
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

    const categoriesToUse = await this.categoryService.findAll(userId);

    const transactionsToCategorize = extractedTransactions.map((transaction) => ({
      description: transaction.rawDescription,
      amount: transaction.rawAmount,
      date: transaction.date,
      type: transaction.type,
    }));

    const categorizedResults = await this.aiService.categorizeTransactionsBatch(
      transactionsToCategorize,
      userId,
      null,
      categoriesToUse,
    );

    const transactions: ParsedTransaction[] = categorizedResults.map((result) => ({
      description: result.description,
      amount: result.amount / 100,
      date: result.date ?? new Date().toISOString().split('T')[0],
      type: result.type ?? 'expense',
      categoryId: result.categoryId ?? null,
      subCategoryId: result.subCategoryId ?? null,
      category: result.categoryName,
      subCategory: result.subCategoryName,
      confidence: result.confidence,
      status: 'review',
      account: 'Importado',
    }));

    return { fileName: filename, totalFound: transactions.length, transactions };
  }
}

export const invoiceService = new InvoiceService();
