import { FastifyReply, FastifyRequest } from 'fastify';
import { InvoiceParserService } from './invoice.parser.service';
import { TransactionAIService } from '../transactions/transactions.ai.service';
import { DEFAULT_CATEGORIES } from '../transactions/categories';
import { getLogger } from '../../lib/logger-instance';

let parserService: InvoiceParserService | null = null;
let aiService: TransactionAIService | null = null;

function getParserService() {
  if (!parserService) {
    parserService = new InvoiceParserService(getLogger());
  }
  return parserService;
}

function getAIService() {
  if (!aiService) {
    aiService = new TransactionAIService(getLogger());
  }
  return aiService;
}

export class InvoiceController {
  /**
   * POST /invoices/parse
   *
   * Recebe um arquivo PDF ou CSV de fatura de cartão de crédito,
   * extrai as transações usando regex/pdf-parse, categoriza via IA,
   * e retorna o JSON das transações para revisão no frontend.
   *
   * Não salva nada no banco — o frontend salva no Supabase após revisão.
   */
  static async parse(request: FastifyRequest, reply: FastifyReply) {
    let data: Awaited<ReturnType<typeof request.file>>;
    try {
      data = await request.file();
    } catch {
      return reply.status(400).send({ message: 'Nenhum arquivo enviado.' });
    }

    if (!data) {
      return reply.status(400).send({ message: 'Nenhum arquivo encontrado no campo "file".' });
    }

    const allowedMimetypes = [
      'application/pdf',
      'text/csv',
      'application/csv',
      'text/plain',
      'application/vnd.ms-excel',
      'application/octet-stream',
    ];

    const fileBuffer = await data.toBuffer();

    if (fileBuffer.length === 0) {
      return reply.status(400).send({ message: 'Arquivo vazio.' });
    }

    let extractedTransactions;
    try {
      extractedTransactions = await getParserService().parse(
        fileBuffer,
        data.mimetype,
        data.filename
      );
    } catch (err: any) {
      request.log.error({ err }, 'Erro ao parsear arquivo');
      return reply.status(422).send({
        message: 'Não foi possível extrair transações do arquivo. Verifique o formato.',
        detail: err?.message
      });
    }

    if (extractedTransactions.length === 0) {
      return reply.status(422).send({
        message: 'Nenhuma transação encontrada no arquivo. Verifique se o formato é suportado.'
      });
    }

    // Categoriza cada transação via Ollama (em paralelo, com limite de concorrência pra não explodir a API)
    const CONCURRENCY = 3;
    const results = [];

    for (let i = 0; i < extractedTransactions.length; i += CONCURRENCY) {
      const batch = extractedTransactions.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.all(
        batch.map(async (tx) => {
          const categorization = await getAIService().categorizeTransaction(
            tx.rawDescription,
            tx.rawAmount,
            DEFAULT_CATEGORIES
          );
          return {
            description: tx.rawDescription,
            amount: tx.rawAmount / 100, // converte centavos para reais
            date: tx.date,
            type: tx.type,
            category: categorization.categoryName,
            subCategory: categorization.subCategoryName,
            confidence: categorization.confidence,
            status: 'review' as const,
            account: 'Importado',
          };
        })
      );
      results.push(...batchResults);
    }

    return reply.status(200).send({
      fileName: data.filename,
      totalFound: results.length,
      transactions: results,
    });
  }
}
