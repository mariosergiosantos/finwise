import { supabase, getUserSupabase } from '../../lib/supabase';
import { differenceInDays, parseISO } from 'date-fns';

export class AnalyticsService {
  /**
   * Módulo 1: Análise Gastos Fixos vs. Variáveis (Regra 50-30-20)
   */
  async getRule503020(userId: string, month: number, year: number, token?: string) {
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    console.log(`Querying for user: ${userId}, Range: ${startDate} to ${endDate} (Token present: ${!!token})`);

    const client = token ? getUserSupabase(token) : supabase;

    const { data: transactions, error } = await client
      .from('transactions')
      .select('id, amount, type, category, sub_category, transaction_date')
      .eq('user_id', userId)
      .gte('transaction_date', startDate)
      .lte('transaction_date', endDate);

    console.log('Transactions found:', transactions?.length || 0);
    if (transactions?.length === 0) {
      console.log('No transactions found. userId:', userId);
    }

    if (error) throw error;

    const mapping = {
      ESSENTIAL: ['Moradia', 'Saúde', 'Educação', 'Supermercado', 'Combustível', 'Transporte'],
      LIFESTYLE: ['Restaurante', 'Delivery/Lanches', 'Café/Padaria', 'Lazer/Entretenimento', 'Compras', 'Uber/99'],
      FINANCIAL_GOALS: ['Financeiro', 'Investimentos', 'Empréstimos/Parcelas']
    };

    let totalIncome = 0;
    let essential = 0;
    let lifestyle = 0;
    let savings = 0;

    for (const tx of transactions ?? []) {
      const amount = Number(tx.amount);
      if (tx.type === 'income') {
        totalIncome += amount;
      } else {
        const cat = tx.category;
        const sub = tx.sub_category;

        if (mapping.ESSENTIAL.includes(cat) || (sub && mapping.ESSENTIAL.includes(sub))) {
          essential += amount;
        } else if (mapping.LIFESTYLE.includes(cat) || (sub && mapping.LIFESTYLE.includes(sub))) {
          lifestyle += amount;
        } else if (mapping.FINANCIAL_GOALS.includes(cat) || (sub && mapping.FINANCIAL_GOALS.includes(sub))) {
          savings += amount;
        } else {
          // Default to lifestyle for unknown expenses
          lifestyle += amount;
        }
      }
    }

    const essentialPercent = totalIncome > 0 ? (essential / totalIncome) * 100 : 0;
    const lifestylePercent = totalIncome > 0 ? (lifestyle / totalIncome) * 100 : 0;
    const savingsPercent = totalIncome > 0 ? (savings / totalIncome) * 100 : 0;

    return {
      total_income: Math.round(totalIncome * 100) / 100,
      essential_percent: Math.round(essentialPercent),
      lifestyle_percent: Math.round(lifestylePercent),
      savings_percent: Math.round(savingsPercent)
    };
  }

  /**
   * Módulo 2: Relatório de Recorrências e Assinaturas (SaaS Hunter)
   */
  async getSaaSHunter(userId: string, token?: string) {
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

    const client = token ? getUserSupabase(token) : supabase;

    const { data: transactions, error } = await client
      .from('transactions')
      .select('id, description, amount, transaction_date')
      .eq('user_id', userId)
      .eq('type', 'expense')
      .gte('transaction_date', ninetyDaysAgo.toISOString())
      .order('transaction_date', { ascending: false });

    if (error) throw error;

    const subscriptions: Record<string, any[]> = {};

    // Normalização e Agrupamento
    for (const tx of transactions ?? []) {
      const rawDescription = tx.description || '';

      const normalizedDescription = rawDescription.replace(/[^a-zA-Z\s]/g, '').trim().toUpperCase();
      if (!normalizedDescription) continue;

      if (!subscriptions[normalizedDescription]) subscriptions[normalizedDescription] = [];
      subscriptions[normalizedDescription].push({
        ...tx,
        date: parseISO(tx.transaction_date),
        amount: Number(tx.amount)
      });
    }

    const result = [];

    for (const [name, items] of Object.entries(subscriptions)) {
      if (items.length < 2) continue;

      // Ordena por data crescente para verificar recorrência
      const sorted = [...items].sort((a, b) => a.date.getTime() - b.date.getTime());
      let recurringCount = 0;
      let hasIncreased = false;
      let hasDuplicate = false;

      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1];
        const current = sorted[i];

        const days = differenceInDays(current.date, prev.date);
        const amountDiff = Math.abs(current.amount - prev.amount) / prev.amount;

        // Se intervalo ~30 dias e variação < 5% (ou aumento capturado separadamente)
        if (days >= 25 && days <= 35) {
          if (amountDiff < 0.05) {
            recurringCount++;
          }
          if (current.amount > prev.amount * 1.05) {
            hasIncreased = true;
          }
        }

        // Cobrança duplicada (mesmo mês)
        if (days < 20) {
          hasDuplicate = true;
        }
      }

      if (recurringCount >= 1) {
        const last = sorted[sorted.length - 1];
        const nextExpectedDate = new Date(last.date);
        nextExpectedDate.setDate(nextExpectedDate.getDate() + 30);

        result.push({
          name,
          last_amount: last.amount,
          next_expected_date: nextExpectedDate.toISOString().split('T')[0],
          status: hasIncreased ? 'increased' : hasDuplicate ? 'duplicate' : 'active'
        });
      }
    }

    return result;
  }

  /**
   * Módulo 3: Comparativo Orçado vs. Realizado (Variance Analysis)
   */
  async getBudgetVariance(userId: string, month: number, year: number, token?: string) {
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    const client = token ? getUserSupabase(token) : supabase;

    // 1. Busch Budgets
    const { data: budgets, error: budgetError } = await client
      .from('budgets')
      .select('category, monthly_limit')
      .eq('user_id', userId);

    if (budgetError) throw budgetError;

    // 2. Busca gastos reais (expense) no mês
    const { data: expenses, error: expenseError } = await client
      .from('transactions')
      .select('category, amount')
      .eq('user_id', userId)
      .eq('type', 'expense')
      .gte('transaction_date', startDate)
      .lte('transaction_date', endDate);

    if (expenseError) throw expenseError;

    // 3. Agrega gastos reais por categoria
    const actualSpent: Record<string, number> = {};
    for (const ex of expenses ?? []) {
      actualSpent[ex.category] = (actualSpent[ex.category] || 0) + Number(ex.amount);
    }

    // 4. Constrói Variância
    return (budgets ?? []).map(b => {
      const spent = actualSpent[b.category] || 0;
      const remaining = Number(b.monthly_limit) - spent;
      return {
        category: b.category,
        budget_limit: Number(b.monthly_limit),
        actual_spent: Math.round(spent * 100) / 100,
        remaining: Math.round(remaining * 100) / 100,
        variance_amount: Math.round(Math.abs(remaining) * 100) / 100,
        variance_percentage: Number(b.monthly_limit) > 0 ? (spent / Number(b.monthly_limit)) * 100 : 0,
        is_over_budget: spent > Number(b.monthly_limit)
      };
    });
  }
}
