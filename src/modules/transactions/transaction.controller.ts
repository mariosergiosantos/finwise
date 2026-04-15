import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { supabase, getUserSupabase } from '../../lib/supabase';
import { listTransactionsSchema } from './transaction.schema';
import { TransactionAIService, ExtractedTransaction } from './transactions.ai.service';
import { InvoiceParserService } from '../invoices/invoice.parser.service';
import { FileParser } from '../../lib/file-parser';

let aiService: TransactionAIService | null = null;
let parserService: InvoiceParserService | null = null;

function getAIService() {
  if (!aiService) {
    aiService = new TransactionAIService();
  }
  return aiService;
}

function getParserService() {
  if (!parserService) {
    parserService = new InvoiceParserService();
  }
  return parserService;
}

export class TransactionController {
  static async list(
    request: FastifyRequest<{ Querystring: z.infer<typeof listTransactionsSchema> }>,
    reply: FastifyReply
  ) {
    const { page, limit, category_id, status } = listTransactionsSchema.parse(request.query);
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = client
      .from('transactions')
      .select('*, category_name:category', { count: 'exact' })
      .eq('user_id', userId)
      .order('transaction_date', { ascending: false })
      .range(from, to);

    if (category_id) query = query.eq('category_id', category_id);
    if (status) query = query.eq('status', status);

    const { data, count, error } = await query;
    if (error) throw error;

    // Usa description diretamente e mapeia campos para o frontend
    const result = (data ?? []).map((t: any) => ({
      ...t,
      date: t.transaction_date,
      description: t.description || '',
    }));

    return reply.send({ data: result, meta: { page, limit, total: count } });
  }

  static async upload(request: FastifyRequest, reply: FastifyReply) {
    const file = await request.file();
    if (!file) return reply.status(400).send({ message: 'No file provided.' });

    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    request.log.info({ filename: file.filename }, 'Processing file upload');

    // Estratégia de extração híbrida: Primeiro tenta via Regex (ParserService)
    // Se falhar ou vier vazio, tenta via IA (mais caro/lento).
    const buffer = await file.toBuffer();
    let extractedTransactions: ExtractedTransaction[] = [];

    try {
      const parsed = await getParserService().parse(buffer, file.mimetype, file.filename);
      extractedTransactions = parsed.map(p => ({
        description: p.rawDescription,
        amount: p.rawAmount, // centavos
        date: p.date,
      }));
      request.log.debug({ count: extractedTransactions.length }, 'Transactions extracted via parser');
    } catch (err) {
      request.log.warn({ error: (err as any)?.message }, 'Parser determinístico falhou, tentando via IA...');
    }

    if (extractedTransactions.length === 0) {
      const text = await FileParser.extractTextFromBuffer(buffer, file.filename);
      extractedTransactions = await getAIService().extractTransactionsFromText(text);
      // O extractTransactionsFromText da IA já retorna amount como float (reais) em alguns casos,
      // mas o categorizeTransactionsBatch espera centavos.
      // Ajuste: O prompt da IA diz "number (ex: -150.50)".
      extractedTransactions = extractedTransactions.map(t => ({
        ...t,
        amount: Math.round(t.amount * 100)
      }));
      request.log.debug({ count: extractedTransactions.length }, 'Transactions extracted via AI');
    }

    // Busca categorias do usuário
    const { data: categories } = await client
      .from('categories')
      .select('id, name, parent_id')
      .eq('user_id', userId)
      .limit(50);

    // Categoriza em lote usando o serviço centralizado e otimizado
    const categorized = await getAIService().categorizeTransactionsBatch(
      extractedTransactions,
      userId,
      client,
      categories ?? []
    );

    const results = [];

    for (const trans of categorized) {
      const { data: trx, error } = await client
        .from('transactions')
        .insert({
          user_id: userId,
          amount: Math.abs(trans.amount) / 100, // Converte para reais para o banco (assumindo que o banco guarda float/decimal)
          type: trans.type,
          transaction_date: trans.date || new Date().toISOString().split('T')[0],
          description: trans.description,
          status: 'confirmed',
          category: trans.categoryName,
          sub_category: trans.subCategoryName,
        })
        .select('id')
        .single();

      if (error) {
        request.log.error(
          { error: error.message, description: trans.description },
          'Error inserting transaction'
        );
        continue;
      }

      results.push({
        transactionId: trx.id,
        description: trans.description,
        suggestedCategory: trans.categoryName,
        suggestedSubCategory: trans.subCategoryName,
        confidence: trans.confidence,
      });
    }

    request.log.info({ uploadedCount: results.length }, 'File upload completed successfully');
    return reply.send({ uploaded: results });
  }

  static async stats(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];

    const { data, error } = await client
      .from('transactions')
      .select('amount, type, status')
      .eq('user_id', userId)
      .gte('transaction_date', startOfMonth);

    if (error) throw error;

    const income = (data ?? [])
      .filter((t: any) => t.type === 'income')
      .reduce((s: number, t: any) => s + Number(t.amount), 0);

    const expenses = (data ?? [])
      .filter((t: any) => t.type === 'expense')
      .reduce((s: number, t: any) => s + Number(t.amount), 0);

    const dayOfMonth = now.getDate();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const dailyBurnRate = expenses / dayOfMonth;
    const projectedExpenses = dailyBurnRate * daysInMonth;

    return reply.send({
      income_cents: Math.round(income * 100),
      expenses_cents: Math.round(expenses * 100),
      balance_cents: Math.round((income - expenses) * 100),
      burn_rate: {
        daily_avg_cents: Math.round(dailyBurnRate * 100),
        projected_month_cents: Math.round(projectedExpenses * 100),
      },
    });
  }
}