import type { FastifyReply, FastifyRequest } from 'fastify';
import { supabase } from '../../lib/supabase';
import { TransactionAIService } from './transactions.ai.service';
import { FileParser } from '../../lib/file-parser';

const aiService = new TransactionAIService();

export class TransactionController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { page = '1', limit = '10', category_id, status } = request.query as any;
    const userId = (request.user as any).sub;

    const from = (Number(page) - 1) * Number(limit);
    const to = from + Number(limit) - 1;

    let query = supabase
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

    const userId = (request.user as any).sub;

    // Extrai texto do arquivo
    const buffer = await file.toBuffer();
    const text = await FileParser.extractTextFromBuffer(buffer, file.filename);

    // Usa IA para extrair transações estruturadas do texto bruto
    const extractedTransactions = await aiService.extractTransactionsFromText(text);

    // Busca categorias do usuário (incluindo hierarquia) para a IA escolher
    const { data: categories } = await supabase
      .from('categories')
      .select('id, name, parent_id')
      .eq('user_id', userId);

    const results = [];

    for (const trans of extractedTransactions) {
      const aiResult = await aiService.categorizeTransaction(
        trans.description,
        trans.amount * 100, // Passa em cents para manter compatibilidade com o prompt atual
        categories ?? [],
      );

      const { data: trx, error } = await supabase
        .from('transactions')
        .insert({
          user_id: userId,
          amount: Math.abs(trans.amount),
          type: trans.amount >= 0 ? 'income' : 'expense',
          transaction_date: trans.date || new Date().toISOString().split('T')[0],
          description: trans.description,
          status: 'confirmed',
          category: aiResult.subCategoryName || aiResult.categoryName || 'Outros',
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
        suggestedCategory: aiResult.categoryName,
        suggestedSubCategory: aiResult.subCategoryName,
        confidence: aiResult.confidence,
      });
    }

    return reply.send({ uploaded: results });
  }

  static async stats(request: FastifyRequest, reply: FastifyReply) {
    const userId = (request.user as any).sub;
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

    const { data, error } = await supabase
      .from('transactions')
      .select('amount_cents, status')
      .eq('user_id', userId)
      .gte('date', startOfMonth);

    if (error) throw error;

    const income = (data ?? []).filter((t: any) => t.amount_cents > 0).reduce((s: number, t: any) => s + t.amount_cents, 0);
    const expenses = (data ?? []).filter((t: any) => t.amount_cents < 0).reduce((s: number, t: any) => s + t.amount_cents, 0);

    const dayOfMonth = now.getDate();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const dailyBurnRate = Math.abs(expenses) / dayOfMonth;
    const projectedExpenses = dailyBurnRate * daysInMonth;

    return reply.send({
      income_cents: income,
      expenses_cents: expenses,
      balance_cents: income + expenses,
      burn_rate: {
        daily_avg_cents: Math.round(dailyBurnRate),
        projected_month_cents: Math.round(projectedExpenses),
      },
    });
  }
}
