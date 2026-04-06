import type { FastifyReply, FastifyRequest } from 'fastify';
import { supabase, getUserSupabase } from '../../lib/supabase';
import { TransactionAIService } from './transactions.ai.service';
import { FileParser } from '../../lib/file-parser';
import { getLogger } from '../../lib/logger-instance';

export class TransactionController {
  private static _aiService: TransactionAIService | null = null;

  private static get aiService() {
    if (!this._aiService) {
      this._aiService = new TransactionAIService(getLogger());
    }
    return this._aiService;
  }

  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { page = '1', limit = '10', category_id, status } = request.query as any;
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    const from = (Number(page) - 1) * Number(limit);
    const to = from + Number(limit) - 1;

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

    return reply.send({ data: result, meta: { page: Number(page), limit: Number(limit), total: count } });
  }

  static async upload(request: FastifyRequest, reply: FastifyReply) {
    const file = await request.file();
    if (!file) return reply.status(400).send({ message: 'No file provided.' });

    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    request.log.info({ filename: file.filename }, 'Processing file upload');

    // Extrai texto do arquivo
    const buffer = await file.toBuffer();
    const text = await FileParser.extractTextFromBuffer(buffer, file.filename);

    // Usa IA para extrair transações estruturadas do texto bruto
    const extractedTransactions = await this.aiService.extractTransactionsFromText(text);
    request.log.debug({ count: extractedTransactions.length }, 'Transactions extracted');

    // Busca categorias do usuário (incluindo hierarquia) para a IA escolher - limitando a 50 como solicitado
    const { data: categories } = await client
      .from('categories')
      .select('id, name, parent_id')
      .eq('user_id', userId)
      .limit(50);

    const results = [];
    const batchCache = new Map<string, { category: string, subCategory?: string }>();

    // Otimização: Buscar histórico para todas as descrições únicas de uma vez só (evita N+1 queries)
    const uniqueDescriptions = Array.from(new Set(extractedTransactions.map(t => t.description)));
    const { data: historicalData } = await client
      .from('transactions')
      .select('description, category, sub_category')
      .eq('user_id', userId)
      .in('description', uniqueDescriptions)
      .order('transaction_date', { ascending: false });

    // Mapear o histórico mais recente para cada descrição
    const historyMap = new Map<string, { category: string, subCategory: string }>();
    if (historicalData) {
      for (const item of historicalData) {
        if (!historyMap.has(item.description)) {
          historyMap.set(item.description, {
            category: item.category,
            subCategory: item.sub_category || 'Geral'
          });
        }
      }
    }

    for (const trans of extractedTransactions) {
      let category = 'Outros';
      let subCategory = 'Geral';
      let confidence = 1.0;

      // 1. Verificar Cache de Lote (mesmo estabelecimento no mesmo upload)
      if (batchCache.has(trans.description)) {
        const cached = batchCache.get(trans.description)!;
        category = cached.category;
        subCategory = cached.subCategory || 'Geral';
      } else if (historyMap.has(trans.description)) {
        // 2. Usar Histórico pré-carregado
        const historical = historyMap.get(trans.description)!;
        category = historical.category;
        subCategory = historical.subCategory;
        // Alimentar o cache de lote para próximas transações iguais no mesmo upload
        batchCache.set(trans.description, { category, subCategory });
      } else {
        // 3. Caso não tenha no histórico, usar IA
        const aiResult = await this.aiService.categorizeTransaction(
          trans.description,
          trans.amount * 100,
          categories ?? [],
        );
        category = aiResult.categoryName;
        subCategory = aiResult.subCategoryName || 'Geral';
        confidence = aiResult.confidence;

        // Alimentar o cache de lote para próximas transações iguais no mesmo upload
        batchCache.set(trans.description, { category, subCategory });
      }

      const { data: trx, error } = await client
        .from('transactions')
        .insert({
          user_id: userId,
          amount: Math.abs(trans.amount),
          type: trans.amount >= 0 ? 'income' : 'expense',
          transaction_date: trans.date || new Date().toISOString().split('T')[0],
          description: trans.description,
          status: 'confirmed',
          category: category,
          sub_category: subCategory,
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
        suggestedCategory: category,
        suggestedSubCategory: subCategory,
        confidence: confidence,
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