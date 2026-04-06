import { FastifyReply, FastifyRequest } from 'fastify';
import { InvoiceParserService } from './invoice.parser.service';
import { TransactionAIService, ExistingCategory } from '../transactions/transactions.ai.service';
import { getUserSupabase, supabase } from '../../lib/supabase';
import { getLogger } from '../../lib/logger-instance';
import { DEFAULT_CATEGORIES } from '../transactions/categories';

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
   * extrai as transações usando regex/pdf-parse, categoriza via esquema híbrido
   * (Histórico + Cache + IA), e retorna o JSON das transações para revisão no frontend.
   *
   * Não salva nada no banco — o frontend salva no Supabase após revisão.
   */
  static async parse(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    request.log.info(
      { userId, hasToken: !!token, contentType: request.headers['content-type'] },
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

    // Busca categorias do usuário (incluindo hierarquia) para a IA escolher
    const { data: userCategories } = await client
      .from('categories')
      .select('id, name, parent_id')
      .eq('user_id', userId);

    const categoriesToUse: ExistingCategory[] = (userCategories && userCategories.length > 0)
      ? userCategories as ExistingCategory[]
      : DEFAULT_CATEGORIES;

    // Converte para o formato esperado pelo categorizeTransactionsBatch
    const transactionsToCategorize = extractedTransactions.map(tx => ({
      description: tx.rawDescription,
      amount: tx.rawAmount, // em centavos
      date: tx.date
    }));

    // Categoriza em lote usando o serviço otimizado
    const categorizedResults = await getAIService().categorizeTransactionsBatch(
      transactionsToCategorize,
      userId,
      client,
      categoriesToUse
    );

    // Mapeia de volta para o formato esperado pelo frontend
    const results = categorizedResults.map(res => ({
      description: res.description,
      amount: res.amount / 100, // converte centavos para reais
      date: res.date,
      type: res.type,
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
