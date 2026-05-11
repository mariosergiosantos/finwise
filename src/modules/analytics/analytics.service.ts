import { prisma } from '../../lib/prisma';
import { differenceInDays, parseISO } from 'date-fns';
import { aiAdapter } from '../../lib/ai-adapter';
import { Logged } from '../../lib/logger.decorator';
import type { ContextualLogger } from '../../lib/logger';
import { z } from 'zod';

const aiInsightPayloadSchema = z.array(z.object({
  title: z.string().min(1).max(80),
  description: z.string().min(1).max(240),
  savingsAmount: z.number().min(0).default(0),
  type: z.enum(['saving', 'alert', 'tip']).default('tip'),
})).min(1).max(4);

const SAAS_HUNTER_TRANSACTION_LIMIT = 1000;

@Logged('Analytics')
export class AnalyticsService {
  private logger!: ContextualLogger;

  private sanitizePromptText(text: string): string {
    return text
      .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF]')
      .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, '[CNPJ]')
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL]')
      .replace(/\b\d{10,}\b/g, '[NUM_CONTA]')
      .trim();
  }

  /** Constrói range de datas em UTC para evitar drift de timezone no comparativo com @db.Date */
  private monthRange(year: number, month: number) {
    const startDate = new Date(Date.UTC(year, month - 1, 1));
    const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
    return { startDate, endDate };
  }

  /**
   * Módulo 1: Análise Gastos Fixos vs. Variáveis (Regra 50-30-20)
   */
  async getRule503020(userId: string, month: number, year: number) {
    const { startDate, endDate } = this.monthRange(year, month);

    this.logger?.debug({ userId, startDate, endDate }, `Querying 50-30-20 rule data`);

    const transactions = await prisma.transaction.findMany({
      where: {
        userId,
        billingDate: { gte: startDate, lte: endDate },
      },
      select: {
        id: true, amount: true, type: true, transactionDate: true,
        category: { select: { ruleType: true } },
        subCategory: { select: { ruleType: true } },
      }
    });

    this.logger?.debug({ count: transactions?.length || 0 }, `Transactions retrieved`);
    if (!transactions || transactions.length === 0) {
      this.logger?.info({ userId }, `No transactions found for period`);
    }

    let totalIncome = 0;
    let essential = 0;
    let lifestyle = 0;
    let savings = 0;

    for (const tx of transactions ?? []) {
      const amount = Number(tx.amount);
      if (tx.type === 'income') {
        totalIncome += amount;
      } else {
        const ruleType = tx.category?.ruleType ?? tx.subCategory?.ruleType ?? null;
        if (ruleType === 'ESSENTIAL') {
          essential += amount;
        } else if (ruleType === 'FINANCIAL_GOALS') {
          savings += amount;
        } else {
          lifestyle += amount;
        }
      }
    }

    const essentialPercent = totalIncome > 0 ? (essential / totalIncome) * 100 : 0;
    const lifestylePercent = totalIncome > 0 ? (lifestyle / totalIncome) * 100 : 0;
    const savingsPercent = totalIncome > 0 ? (savings / totalIncome) * 100 : 0;

    return {
      totalIncome: Math.round(totalIncome * 100) / 100,
      essentialPercent: Math.round(essentialPercent),
      lifestylePercent: Math.round(lifestylePercent),
      savingsPercent: Math.round(savingsPercent)
    };
  }

  /**
   * Módulo 2: Relatório de Recorrências e Assinaturas (SaaS Hunter)
   */
  async getSaaSHunter(userId: string) {
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

    const transactions = await prisma.transaction.findMany({
      where: {
        userId,
        type: 'expense',
        transactionDate: {
          gte: ninetyDaysAgo
        }
      },
      select: { id: true, description: true, amount: true, transactionDate: true },
      orderBy: { transactionDate: 'desc' },
      take: SAAS_HUNTER_TRANSACTION_LIMIT
    });

    const subscriptions: Record<string, any[]> = {};

    // Normalização e Agrupamento
    for (const tx of transactions ?? []) {
      const rawDescription = tx.description || '';

      const normalizedDescription = rawDescription.replace(/[^a-zA-Z\s]/g, '').trim().toUpperCase();
      if (!normalizedDescription) continue;

      if (!subscriptions[normalizedDescription]) subscriptions[normalizedDescription] = [];
      subscriptions[normalizedDescription].push({
        ...tx,
        date: tx.transactionDate,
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
          lastAmount: last.amount,
          nextExpectedDate: nextExpectedDate.toISOString().split('T')[0],
          status: hasIncreased ? 'increased' : hasDuplicate ? 'duplicate' : 'active'
        });
      }
    }

    return result;
  }

  /**
   * Módulo 3: Comparativo Orçado vs. Realizado (Variance Analysis)
   */
  async getBudgetVariance(userId: string, month: number, year: number) {
    const { startDate, endDate } = this.monthRange(year, month);

    // 1. Busca orçamentos com nome da categoria
    const budgets = await prisma.budget.findMany({
      where: { userId, month, year },
      select: { monthlyLimit: true, category: { select: { id: true, name: true } } }
    });

    // 2. Busca gastos reais (expense) no mês
    const expenses = await prisma.transaction.findMany({
      where: {
        userId,
        type: 'expense',
        billingDate: { gte: startDate, lte: endDate },
      },
      select: { amount: true, category: { select: { name: true } } }
    });

    // 3. Agrega gastos reais por nome de categoria
    const actualSpent: Record<string, number> = {};
    for (const ex of expenses ?? []) {
      const catName = ex.category?.name ?? 'Outros';
      actualSpent[catName] = (actualSpent[catName] || 0) + Number(ex.amount);
    }

    // 4. Constrói Variância
    return (budgets ?? []).map(b => {
      const catName = b.category?.name ?? 'Outros';
      const spent = actualSpent[catName] || 0;
      const remaining = Number(b.monthlyLimit) - spent;
      return {
        category: catName,
        categoryId: b.category?.id,
        budgetLimit: Number(b.monthlyLimit),
        actualSpent: Math.round(spent * 100) / 100,
        remaining: Math.round(remaining * 100) / 100,
        varianceAmount: Math.round(Math.abs(remaining) * 100) / 100,
        variancePercentage: Number(b.monthlyLimit) > 0 ? (spent / Number(b.monthlyLimit)) * 100 : 0,
        isOverBudget: spent > Number(b.monthlyLimit)
      };
    });
  }

  /**
   * Módulo 3.1: Gastos por Orçamento (Formato Record para UI)
   */
  async getBudgetSpending(userId: string, month: number, year: number) {
    const { startDate, endDate } = this.monthRange(year, month);

    const expenses = await prisma.transaction.findMany({
      where: {
        userId,
        type: 'expense',
        billingDate: { gte: startDate, lte: endDate },
      },
      select: { amount: true, category: { select: { name: true } } }
    });

    const spending: Record<string, number> = {};
    for (const ex of expenses ?? []) {
      const catName = ex.category?.name ?? 'Outros';
      spending[catName] = (spending[catName] || 0) + Number(ex.amount);
    }
    return spending;
  }

  /**
   * Módulo 5: Resumo de Fluxo de Caixa (Últimos 6 meses)
   */
  async getSummary(userId: string) {
    const results = [];
    const now = new Date();

    for (let i = 5; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const month = date.getMonth() + 1;
      const year = date.getFullYear();
      const monthName = date.toLocaleString('pt-BR', { month: 'short' });

      const { startDate, endDate } = this.monthRange(year, month);

      const transactions = await prisma.transaction.findMany({
        where: {
          userId,
          billingDate: { gte: startDate, lte: endDate },
        },
        select: { amount: true, type: true }
      });

      let income = 0;
      let expenses = 0;

      for (const tx of transactions ?? []) {
        if (tx.type === 'income') income += Number(tx.amount);
        else expenses += Number(tx.amount);
      }

      results.push({
        month: monthName.charAt(0).toUpperCase() + monthName.slice(1).replace('.', ''),
        income: Math.round(income),
        expenses: Math.round(expenses)
      });
    }

    return results;
  }

  /**
   * Módulo 4: Geração de Insights com Gemini AI
   */
  async generateAIInsights(userId: string) {
    // 1. Gather all necessary data
    const month = new Date().getMonth() + 1; // getMonth is 0-indexed, but our params are 1-indexed
    const year = new Date().getFullYear();

    const [rule503020, saas, variance, rawTransactions] = await Promise.all([
      this.getRule503020(userId, month, year),
      this.getSaaSHunter(userId),
      this.getBudgetVariance(userId, month, year),
      prisma.transaction.findMany({
        where: { userId },
        select: {
          description: true, amount: true, type: true, transactionDate: true,
          category: { select: { name: true } },
        },
        orderBy: { transactionDate: 'desc' },
        take: 70
      })
    ]);

    const transactions = rawTransactions.map(tx => ({
      description: this.sanitizePromptText(tx.description),
      amount: Number(tx.amount),
      type: tx.type,
      category: tx.category?.name ?? 'Outros',
      transactionDate: tx.transactionDate,
    }));

    // 2. Prepare the context for Gemini
    const context = {
      summary: rule503020,
      subscriptions: saas,
      budgets_variance: variance,
      recent_transactions: transactions
    };

    const prompt = `
      Atue como um Especialista em Finanças Pessoais de alto nível. Analise os seguintes dados do usuário:
      ${JSON.stringify(context, null, 2)}

      Com base nesses dados, gere de 2 a 4 insights financeiros curtos e impactantes para ajudar o usuário a melhorar sua vida financeira.
      O seu objetivo é ser didático e prático.

      Retorne APENAS um JSON no formato de lista abaixo:
      [{
        "title": "Título curto (máximo 40 caracteres)",
        "description": "Explicação do insight e dica prática (máximo 140 caracteres)",
        "savingsAmount": 0, // Valor estimado de economia se aplicável, senão 0
        "type": "saving", // 'saving' para economias, 'alert' para pontos de atenção, 'tip' para dicas gerais
      }]
    `;

    try {
      const { text: responseText, provider } = await aiAdapter.generate(prompt, { format: 'json' });
      this.logger?.info({ provider }, `AI insights generated`);

      // Limpa possíveis marcações de markdown do JSON
      const jsonContent = responseText.replace(/\`\`\`json|\`\`\`/g, '').trim();

      const insights = aiInsightPayloadSchema.parse(JSON.parse(jsonContent));

      // 3. Persist to Database
      // Clear old insights first
      await prisma.aiInsight.deleteMany({
        where: { userId }
      });

      // Insert new ones
      const toInsert = insights.map((ins: any) => ({
        userId: userId,
        title: ins.title,
        description: ins.description,
        savingsAmount: ins.savingsAmount || 0,
        type: ins.type || 'tip'
      }));

      await prisma.aiInsight.createMany({
        data: toInsert
      });

      const data = await prisma.aiInsight.findMany({
        where: { userId }
      });

      return data.map(d => ({
        ...d,
        savings_amount: Number(d.savingsAmount),
        created_at: d.createdAt
      }));
    } catch (err) {
      this.logger?.error({ error: err }, 'Failed to generate AI insights');
      throw new Error('Falha ao gerar insights com IA');
    }
  }

  async getAIInsights(userId: string) {
    const data = await prisma.aiInsight.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' }
    });

    return data.map(d => ({
      ...d,
      savingsAmount: Number(d.savingsAmount),
      createdAt: d.createdAt
    }));
  }

  /**
   * Overview Consolidado: todos os dados da tela de análise em uma única chamada
   */
  async getOverview(userId: string, month: number, year: number) {
    const { startDate, endDate } = this.monthRange(year, month);

    // Queries paralelas: transações do período, orçamentos e SaaS hunter
    const [periodTxs, budgets, saasAnalysis] = await Promise.all([
      prisma.transaction.findMany({
        where: { userId, billingDate: { gte: startDate, lte: endDate } },
        select: {
          amount: true, type: true, account: true,
          category: { select: { id: true, name: true, ruleType: true } },
          subCategory: { select: { id: true, name: true, ruleType: true } },
        }
      }),
      prisma.budget.findMany({
        where: { userId, month, year },
        select: { monthlyLimit: true, category: { select: { id: true, name: true } } }
      }),
      this.getSaaSHunter(userId)
    ]);

    // ── Agregações base ────────────────────────────────────────────────────────
    let totalSpent = 0;
    let totalIncome = 0;
    let essential = 0;
    let lifestyle = 0;
    let savings = 0;

    const categoryMap: Record<string, number> = {};
    const subcategoryMap: Record<string, { amount: number; category: string }> = {};
    const institutionMap: Record<string, number> = {};

    for (const tx of periodTxs) {
      const amount = Number(tx.amount);

      if (tx.type === 'income') {
        totalIncome += amount;
        continue;
      }

      totalSpent += amount;

      // 50-30-20 via ruleType do banco
      const ruleType = tx.category?.ruleType ?? tx.subCategory?.ruleType ?? null;
      if (ruleType === 'ESSENTIAL') {
        essential += amount;
      } else if (ruleType === 'FINANCIAL_GOALS') {
        savings += amount;
      } else {
        lifestyle += amount;
      }

      // Por categoria
      const cat = tx.category?.name ?? 'Outros';
      categoryMap[cat] = (categoryMap[cat] || 0) + amount;

      // Por subcategoria
      const sub = tx.subCategory?.name;
      if (sub) {
        if (!subcategoryMap[sub]) subcategoryMap[sub] = { amount: 0, category: cat };
        subcategoryMap[sub].amount += amount;
      }

      // Por instituição
      const institution = tx.account || 'Não informado';
      institutionMap[institution] = (institutionMap[institution] || 0) + amount;
    }

    // ── Regra 50-30-20 ────────────────────────────────────────────────────────
    const essentialPercent = totalIncome > 0 ? (essential / totalIncome) * 100 : 0;
    const lifestylePercent = totalIncome > 0 ? (lifestyle / totalIncome) * 100 : 0;
    const savingsPercent = totalIncome > 0 ? (savings / totalIncome) * 100 : 0;

    const financialRule = {
      totalIncome: Math.round(totalIncome * 100) / 100,
      essential: Math.round(essential * 100) / 100,
      lifestyle: Math.round(lifestyle * 100) / 100,
      savings: Math.round(savings * 100) / 100,
      essentialPercent: Math.round(essentialPercent * 10) / 10,
      lifestylePercent: Math.round(lifestylePercent * 10) / 10,
      savingsPercent: Math.round(savingsPercent * 10) / 10
    };

    // ── Meta de saúde financeira ───────────────────────────────────────────────
    const essentialOk = essentialPercent <= 50;
    const lifestyleOk = lifestylePercent <= 30;
    const savingsOk = savingsPercent >= 20;
    const healthScore = (essentialOk ? 33 : Math.max(0, 33 - Math.round((essentialPercent - 50) / 2)))
      + (lifestyleOk ? 33 : Math.max(0, 33 - Math.round((lifestylePercent - 30) / 2)))
      + (savingsOk ? 34 : Math.max(0, Math.round((savingsPercent / 20) * 34)));

    const healthGoal = {
      score: Math.min(100, Math.max(0, healthScore)),
      status: healthScore >= 80 ? 'excellent' : healthScore >= 60 ? 'good' : healthScore >= 40 ? 'warning' : 'critical' as string,
      details: { essentialOk, lifestyleOk, savingsOk }
    };

    // ── Acurácia do orçamento ──────────────────────────────────────────────────
    const budgetAccuracy = budgets.map(b => {
      const catName = b.category?.name ?? 'Outros';
      const spent = categoryMap[catName] || 0;
      const limit = Number(b.monthlyLimit);
      const remaining = limit - spent;
      return {
        category: catName,
        categoryId: b.category?.id,
        budgetLimit: limit,
        actualSpent: Math.round(spent * 100) / 100,
        remaining: Math.round(remaining * 100) / 100,
        varianceAmount: Math.round(Math.abs(remaining) * 100) / 100,
        variancePercentage: limit > 0 ? Math.round((spent / limit) * 1000) / 10 : 0,
        isOverBudget: spent > limit
      };
    });

    // ── Gastos por categoria ───────────────────────────────────────────────────
    const spendingByCategory = Object.entries(categoryMap)
      .map(([category, amount]) => ({
        category,
        amount: Math.round(amount * 100) / 100,
        percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 1000) / 10 : 0
      }))
      .sort((a, b) => b.amount - a.amount);

    // ── Top subcategorias ──────────────────────────────────────────────────────
    const topSubcategories = Object.entries(subcategoryMap)
      .map(([subcategory, { amount, category }]) => ({
        subcategory,
        category,
        amount: Math.round(amount * 100) / 100,
        percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 1000) / 10 : 0
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10);

    // ── Gastos por instituição ─────────────────────────────────────────────────
    const spendingByInstitution = Object.entries(institutionMap)
      .map(([institution, amount]) => ({
        institution,
        amount: Math.round(amount * 100) / 100,
        percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 1000) / 10 : 0
      }))
      .sort((a, b) => b.amount - a.amount);

    return {
      period: { month, year },
      totalSpent: Math.round(totalSpent * 100) / 100,
      totalIncome: Math.round(totalIncome * 100) / 100,
      financialRule,
      healthGoal,
      saasAnalysis,
      budgetAccuracy,
      spendingByCategory,
      topSubcategories,
      spendingByInstitution
    };
  }
}
