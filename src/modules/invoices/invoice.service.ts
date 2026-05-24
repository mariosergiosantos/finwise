import { prisma } from '../../lib/prisma';
import { InvoiceParserService } from './invoice.parser.service';
import { TransactionAIService } from '../transactions/transactions.ai.service';
import { CategoryService } from '../categories/category.service';

export interface ParsedTransaction {
  description: string;
  amount: number; // em reais (já convertido de centavos)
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

  /**
   * Verifica se o usuário tem consentimento de processamento de IA.
   * Retorna false apenas se o consentimento foi explicitamente recusado.
   * null = sem registro = permitido; false = explicitamente recusado.
   */
  async checkAiConsent(userId: string): Promise<boolean> {
    const consent = await prisma.userConsent.findUnique({
      where: { userId },
      select: { aiProcessing: true },
    });
    return consent?.aiProcessing !== false;
  }

  /**
   * Parseia e categoriza transações de uma fatura.
   * Retorna discriminated union para erros ou resultado de sucesso.
   */
  async parseInvoice(
    userId: string,
    fileBuffer: Buffer,
    mimetype: string,
    filename: string
  ): Promise<InvoiceParseOutcome> {
    let extractedTransactions;
    try {
      extractedTransactions = await this.parserService.parse(fileBuffer, mimetype, filename);
    } catch (err: any) {
      return { parseError: true, message: err?.message ?? 'Parse error' };
    }

    if (extractedTransactions.length === 0) {
      return { noTransactions: true };
    }

    const categoriesToUse = await this.categoryService.findAll(userId);

    const transactionsToCategorize = extractedTransactions.map(tx => ({
      description: tx.rawDescription,
      amount: tx.rawAmount,
      date: tx.date,
      type: tx.type,
    }));

    const categorizedResults = await this.aiService.categorizeTransactionsBatch(
      transactionsToCategorize,
      userId,
      null,
      categoriesToUse
    );

    const transactions: ParsedTransaction[] = categorizedResults.map(res => ({
      description: res.description,
      amount: res.amount / 100,
      date: res.date ?? new Date().toISOString().split('T')[0],
      type: res.type ?? 'expense',
      categoryId: res.categoryId ?? null,
      subCategoryId: res.subCategoryId ?? null,
      category: res.categoryName,
      subCategory: res.subCategoryName,
      confidence: res.confidence,
      status: 'review' as const,
      account: 'Importado',
    }));

    return { fileName: filename, totalFound: transactions.length, transactions };
  }
}

export const invoiceService = new InvoiceService();
