import type { FastifyReply, FastifyRequest } from 'fastify';
import { supabase, getUserSupabase } from '../../lib/supabase';
import { TransactionAIService, ExistingCategory } from './transactions.ai.service';
import { FileParser } from '../../lib/file-parser';
import { DEFAULT_CATEGORIES } from './categories';

const aiService = new TransactionAIService();

export class TransactionController {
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

    // Extrai texto do arquivo
    const buffer = await file.toBuffer();
    const text = await FileParser.extractTextFromBuffer(buffer, file.filename);

    // Usa IA para extrair transações estruturadas do texto bruto
    const extractedTransactions = await aiService.extractTransactionsFromText(text);

    // Busca categorias do usuário (incluindo hierarquia) para a IA escolher
    const { data: userCategories } = await client
      .from('categories')
      .select('id, name, parent_id')
      .eq('user_id', userId);

    // Se o usuário não tiver categorias cadastradas, usa as padrão do sistema
    const availableCategories: ExistingCategory[] = (userCategories && userCategories.length > 0)
      ? userCategories
      : DEFAULT_CATEGORIES;

    const results = [];

    for (const trans of extractedTransactions) {
      // 1. Tenta Match Histórico primeiro (Lógica Híbrida)
      let classification = await aiService.findHistoricalMatch(userId, trans.description, token);

      // 2. Se não houver match histórico, consulta a IA
      if (!classification) {
        classification = await aiService.categorizeTransaction(
          trans.description,
          trans.amount * 100,
          availableCategories,
        );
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
          category: classification.categoryName,
          sub_category: classification.subCategoryName,
        })
        .select('id')
        .single();

      if (error) {
        console.error("Erro ao inserir transação:", error);
        continue;
      }

      results.push({
        transactionId: trx.id,
        description: trans.description,
        suggestedCategory: classification.categoryName,
        suggestedSubCategory: classification.subCategoryName,
        confidence: classification.confidence,
      });
    }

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
