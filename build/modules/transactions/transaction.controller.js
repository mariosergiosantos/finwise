"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TransactionController = void 0;
const supabase_1 = require("../../lib/supabase");
const transactions_ai_service_1 = require("./transactions.ai.service");
const file_parser_1 = require("../../lib/file-parser");
const categories_1 = require("./categories");
const aiService = new transactions_ai_service_1.TransactionAIService();
class TransactionController {
    static async list(request, reply) {
        const { page = '1', limit = '10', category_id, status } = request.query;
        const { sub: userId, token } = request.user;
        const client = token ? (0, supabase_1.getUserSupabase)(token) : supabase_1.supabase;
        const from = (Number(page) - 1) * Number(limit);
        const to = from + Number(limit) - 1;
        let query = client
            .from('transactions')
            .select('*, category_name:category', { count: 'exact' })
            .eq('user_id', userId)
            .order('transaction_date', { ascending: false })
            .range(from, to);
        if (category_id)
            query = query.eq('category_id', category_id);
        if (status)
            query = query.eq('status', status);
        const { data, count, error } = await query;
        if (error)
            throw error;
        // Usa description diretamente e mapeia campos para o frontend
        const result = (data ?? []).map((t) => ({
            ...t,
            date: t.transaction_date,
            description: t.description || '',
        }));
        return reply.send({ data: result, meta: { page: Number(page), limit: Number(limit), total: count } });
    }
    static async upload(request, reply) {
        const file = await request.file();
        if (!file)
            return reply.status(400).send({ message: 'No file provided.' });
        const { sub: userId, token } = request.user;
        const client = token ? (0, supabase_1.getUserSupabase)(token) : supabase_1.supabase;
        // Extrai texto do arquivo
        const buffer = await file.toBuffer();
        const text = await file_parser_1.FileParser.extractTextFromBuffer(buffer, file.filename);
        // Usa IA para extrair transações estruturadas do texto bruto
        const extractedTransactions = await aiService.extractTransactionsFromText(text);
        // Busca categorias do usuário (incluindo hierarquia) para a IA escolher
        const { data: userCategories } = await client
            .from('categories')
            .select('id, name, parent_id')
            .eq('user_id', userId);
        // Se o usuário não tiver categorias cadastradas, usa as padrão do sistema
        const availableCategories = (userCategories && userCategories.length > 0)
            ? userCategories
            : categories_1.DEFAULT_CATEGORIES;
        const results = [];
        for (const trans of extractedTransactions) {
            // 1. Tenta Match Histórico primeiro (Lógica Híbrida)
            let classification = await aiService.findHistoricalMatch(userId, trans.description, token);
            // 2. Se não houver match histórico, consulta a IA
            if (!classification) {
                classification = await aiService.categorizeTransaction(trans.description, trans.amount * 100, availableCategories);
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
    static async stats(request, reply) {
        const { sub: userId, token } = request.user;
        const client = token ? (0, supabase_1.getUserSupabase)(token) : supabase_1.supabase;
        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
        const { data, error } = await client
            .from('transactions')
            .select('amount, type, status')
            .eq('user_id', userId)
            .gte('transaction_date', startOfMonth);
        if (error)
            throw error;
        const income = (data ?? [])
            .filter((t) => t.type === 'income')
            .reduce((s, t) => s + Number(t.amount), 0);
        const expenses = (data ?? [])
            .filter((t) => t.type === 'expense')
            .reduce((s, t) => s + Number(t.amount), 0);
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
exports.TransactionController = TransactionController;
