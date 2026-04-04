import type { FastifyReply, FastifyRequest } from 'fastify';
import { supabase } from '../../lib/supabase';
import { encryptSymmetric, decryptSymmetric } from '../../lib/crypto';
import { TransactionAIService } from './transactions.ai.service';

const aiService = new TransactionAIService();

export class TransactionController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { page = '1', limit = '10', category_id, status } = request.query as any;
    const userId = (request.user as any).sub;

    const from = (Number(page) - 1) * Number(limit);
    const to = from + Number(limit) - 1;

    let query = supabase
      .from('transactions')
      .select('*, category:categories(id, name, parent_id)', { count: 'exact' })
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .range(from, to);

    if (category_id) query = query.eq('category_id', category_id);
    if (status) query = query.eq('status', status);

    const { data, count, error } = await query;
    if (error) throw error;

    // Descriptografa description para cada transação
    const result = (data ?? []).map((t: any) => ({
      ...t,
      description: t.encrypted_description
        ? decryptSymmetric(Buffer.from(t.encrypted_description, 'base64'))
        : '',
    }));

    return reply.send({ data: result, meta: { page: Number(page), limit: Number(limit), total: count } });
  }

  static async upload(request: FastifyRequest, reply: FastifyReply) {
    const data = await request.file();
    if (!data) return reply.status(400).send({ message: 'No file provided.' });

    const userId = (request.user as any).sub;

    // Em um cenário real, extraímos o texto do CSV/PDF aqui.
    // Por ora, simulamos linhas para demonstrar o fluxo de IA + criptografia.
    const mockLines = [
      { desc: 'MERCADOLIVRE COMPRAS DIGITAIS', amount_cents: 15990 },
      { desc: 'UBER TRIP SP', amount_cents: 2450 },
      { desc: 'SUPERMERCADO PAO DE ACUCAR', amount_cents: 31200 },
    ];

    // Busca categorias do usuário (incluindo hierarquia) para a IA escolher
    const { data: categories } = await supabase
      .from('categories')
      .select('id, name, parent_id')
      .eq('user_id', userId);

    const results = [];

    for (const line of mockLines) {
      const aiResult = await aiService.categorizeTransaction(
        line.desc,
        line.amount_cents,
        categories ?? [],
      );

      const encrypted = encryptSymmetric(line.desc).toString('base64');

      const { data: trx, error } = await supabase
        .from('transactions')
        .insert({
          user_id: userId,
          amount_cents: line.amount_cents,
          date: new Date().toISOString(),
          encrypted_description: encrypted,
          status: 'COMPLETED',
          category_id: aiResult.subCategoryId || aiResult.categoryId || null,
        })
        .select('id')
        .single();

      if (error) throw error;

      results.push({
        transactionId: trx.id,
        description: line.desc,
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
