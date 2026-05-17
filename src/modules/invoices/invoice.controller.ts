import { FastifyReply, FastifyRequest } from 'fastify';
import { InvoiceParserService } from './invoice.parser.service';
import { TransactionAIService } from '../transactions/transactions.ai.service';
import { CategoryService } from '../categories/category.service';
import { runWithLogContextAsync } from '../../lib/logger-instance';
import { prisma } from '../../lib/prisma';

let parserService: InvoiceParserService | null = null;
let aiService: TransactionAIService | null = null;
let categoryService: CategoryService | null = null;

function getParserService() {
  if (!parserService) {
    parserService = new InvoiceParserService();
  }
  return parserService;
}

function getCategoryService() {
  if (!categoryService) {
    categoryService = new CategoryService();
  }
  return categoryService;
}

function getAIService() {
  if (!aiService) {
    aiService = new TransactionAIService();
  }
  return aiService;
}

export class InvoiceController {
  /**
   * POST /invoices/parse
   *
   * Recebe um arquivo PDF ou CSV de fatura de cartão de crédito,
   * extrai as transações usando regex/pdf-parse, categoriza via esquema híbrido
   * (Histórico + Cache + IA), e retorna o JSON das transações para revisão no frontend.
   *
   * Não salva nada no banco — o frontend salva no banco após revisão.
   */
  static async parse(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const consent = await prisma.userConsent.findUnique({
      where: { userId },
      select: { aiProcessing: true },
    });

    if (consent?.aiProcessing === false) {
      return reply.status(403).send({
        message: 'O processamento de dados por IA está desativado nas suas configurações de privacidade.',
        code: 'AI_PROCESSING_DISABLED',
      });
    }

    request.log.info(
      { userId, contentType: request.headers['content-type'] },
      'Invoice parse request received'
    );

    let data: Awaited<ReturnType<typeof request.file>>;
    try {
      data = await request.file();
    } catch (err) {
      request.log.error({ error: err }, 'Error extracting file from request');
      return reply.status(400).send({ message: 'Nenhum arquivo enviado.' });
    }

    if (!data) {
      return reply.status(400).send({ message: 'Nenhum arquivo encontrado no campo "file".' });
    }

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
        message: 'Não foi possível extrair transações do arquivo. Verifique o formato.'
      });
    }

    if (extractedTransactions.length === 0) {
      return reply.status(422).send({
        message: 'Nenhuma transação encontrada no arquivo. Verifique se o formato é suportado.'
      });
    }

    const categoriesToUse = await getCategoryService().findAll(userId);

    // Converte para o formato esperado pelo categorizeTransactionsBatch
    const transactionsToCategorize = extractedTransactions.map(tx => ({
      description: tx.rawDescription,
      amount: tx.rawAmount, // em centavos
      date: tx.date,
      type: tx.type // 'expense' ou 'income'
    }));

    // Categoriza em lote usando o serviço otimizado
    const categorizedResults = await getAIService().categorizeTransactionsBatch(
      transactionsToCategorize,
      userId,
      null,
      categoriesToUse
    );

    // Mapeia de volta para o formato esperado pelo frontend
    const results = categorizedResults.map(res => ({
      description: res.description,
      amount: res.amount / 100, // converte centavos para reais
      date: res.date,
      type: res.type,
      categoryId: res.categoryId ?? null,
      subCategoryId: res.subCategoryId ?? null,
      category: res.categoryName,
      subCategory: res.subCategoryName,
      confidence: res.confidence,
      status: 'review' as const,
      account: 'Importado',
    }));

    return reply.status(200).send({
      fileName: data.filename,
      totalFound: results.length,
      transactions: results,
    });
  }
}
