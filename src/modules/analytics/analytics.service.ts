import { differenceInDays } from 'date-fns';
import { z } from 'zod';
import { aiAdapter } from '../../lib/ai-adapter';
import { Logged } from '../../lib/logger.decorator';
import type { ContextualLogger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';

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

  private monthRange(year: number, month: number) {
    const startDate = new Date(Date.UTC(year, month - 1, 1));
    const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
    return { startDate, endDate };
  }

  async getRule503020(userId: string, month: number, year: number) {
    const { startDate, endDate } = this.monthRange(year, month);

    this.logger?.debug({ userId, startDate, endDate }, 'Querying 50-30-20 rule data');

    const transactions = await prisma.transaction.findMany({
      where: {
        userId,
        billingDate: { gte: startDate, lte: endDate },
      },
      select: {
        id: true,
        amount: true,
        type: true,
        transactionDate: true,
        category: { select: { ruleType: true } },
        subCategory: { select: { ruleType: true } },
      },
    });

    let totalIncome = 0;
    let essential = 0;
    let lifestyle = 0;
    let savings = 0;

    for (const transaction of transactions ?? []) {
      const amount = Number(transaction.amount);
      if (transaction.type === 'income') {
        totalIncome += amount;
      } else {
        const ruleType = transaction.category?.ruleType ?? transaction.subCategory?.ruleType ?? null;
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
      savingsPercent: Math.round(savingsPercent),
    };
  }

  async getSaaSHunter(userId: string) {
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

    const transactions = await prisma.transaction.findMany({
      where: {
        userId,
        type: 'expense',
        transactionDate: {
          gte: ninetyDaysAgo,
        },
      },
      select: { id: true, description: true, amount: true, transactionDate: true },
      orderBy: { transactionDate: 'desc' },
      take: SAAS_HUNTER_TRANSACTION_LIMIT,
    });

    const subscriptions: Record<string, any[]> = {};

    for (const transaction of transactions ?? []) {
      const rawDescription = transaction.description || '';
      const normalizedDescription = rawDescription.replace(/[^a-zA-Z\s]/g, '').trim().toUpperCase();
      if (!normalizedDescription) continue;

      if (!subscriptions[normalizedDescription]) subscriptions[normalizedDescription] = [];
      subscriptions[normalizedDescription].push({
        ...transaction,
        date: transaction.transactionDate,
        amount: Number(transaction.amount),
      });
    }

    const result = [];

    for (const [name, items] of Object.entries(subscriptions)) {
      if (items.length < 2) continue;

      const sorted = [...items].sort((a, b) => a.date.getTime() - b.date.getTime());
      let recurringCount = 0;
      let hasIncreased = false;
      let hasDuplicate = false;

      for (let index = 1; index < sorted.length; index++) {
        const previous = sorted[index - 1];
        const current = sorted[index];

        const days = differenceInDays(current.date, previous.date);
        const amountDiff = Math.abs(current.amount - previous.amount) / previous.amount;

        if (days >= 25 && days <= 35) {
          if (amountDiff < 0.05) {
            recurringCount++;
          }
          if (current.amount > previous.amount * 1.05) {
            hasIncreased = true;
          }
        }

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
          status: hasIncreased ? 'increased' : hasDuplicate ? 'duplicate' : 'active',
        });
      }
    }

    return result;
  }

  async getBudgetVariance(userId: string, month: number, year: number) {
    const { startDate, endDate } = this.monthRange(year, month);

    const budgets = await prisma.budget.findMany({
      where: { userId, month, year },
      select: { monthlyLimit: true, category: { select: { id: true, name: true } } },
    });

    const expenses = await prisma.transaction.findMany({
      where: {
        userId,
        type: 'expense',
        billingDate: { gte: startDate, lte: endDate },
      },
      select: { amount: true, category: { select: { name: true } } },
    });

    const actualSpent: Record<string, number> = {};
    for (const expense of expenses ?? []) {
      const categoryName = expense.category?.name ?? 'Outros';
      actualSpent[categoryName] = (actualSpent[categoryName] || 0) + Number(expense.amount);
    }

    return (budgets ?? []).map((budget) => {
      const categoryName = budget.category?.name ?? 'Outros';
      const spent = actualSpent[categoryName] || 0;
      const remaining = Number(budget.monthlyLimit) - spent;
      return {
        category: categoryName,
        categoryId: budget.category?.id,
        budgetLimit: Number(budget.monthlyLimit),
        actualSpent: Math.round(spent * 100) / 100,
        remaining: Math.round(remaining * 100) / 100,
        varianceAmount: Math.round(Math.abs(remaining) * 100) / 100,
        variancePercentage: Number(budget.monthlyLimit) > 0 ? (spent / Number(budget.monthlyLimit)) * 100 : 0,
        isOverBudget: spent > Number(budget.monthlyLimit),
      };
    });
  }

  async getBudgetSpending(userId: string, month: number, year: number) {
    const { startDate, endDate } = this.monthRange(year, month);

    const expenses = await prisma.transaction.findMany({
      where: {
        userId,
        type: 'expense',
        billingDate: { gte: startDate, lte: endDate },
      },
      select: { amount: true, category: { select: { name: true } } },
    });

    const spending: Record<string, number> = {};
    for (const expense of expenses ?? []) {
      const categoryName = expense.category?.name ?? 'Outros';
      spending[categoryName] = (spending[categoryName] || 0) + Number(expense.amount);
    }
    return spending;
  }

  async getSummary(userId: string) {
    const results = [];
    const now = new Date();

    for (let index = 5; index >= 0; index--) {
      const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
      const month = date.getMonth() + 1;
      const year = date.getFullYear();
      const monthName = date.toLocaleString('pt-BR', { month: 'short' });

      const { startDate, endDate } = this.monthRange(year, month);

      const transactions = await prisma.transaction.findMany({
        where: {
          userId,
          billingDate: { gte: startDate, lte: endDate },
        },
        select: { amount: true, type: true },
      });

      let income = 0;
      let expenses = 0;

      for (const transaction of transactions ?? []) {
        if (transaction.type === 'income') income += Number(transaction.amount);
        else expenses += Number(transaction.amount);
      }

      results.push({
        month: monthName.charAt(0).toUpperCase() + monthName.slice(1).replace('.', ''),
        income: Math.round(income),
        expenses: Math.round(expenses),
      });
    }

    return results;
  }

  async generateAIInsights(userId: string) {
    const month = new Date().getMonth() + 1;
    const year = new Date().getFullYear();

    const [rule503020, saas, variance, rawTransactions] = await Promise.all([
      this.getRule503020(userId, month, year),
      this.getSaaSHunter(userId),
      this.getBudgetVariance(userId, month, year),
      prisma.transaction.findMany({
        where: { userId },
        select: {
          description: true,
          amount: true,
          type: true,
          transactionDate: true,
          category: { select: { name: true } },
        },
        orderBy: { transactionDate: 'desc' },
        take: 70,
      }),
    ]);

    const transactions = rawTransactions.map((transaction) => ({
      description: this.sanitizePromptText(transaction.description),
      amount: Number(transaction.amount),
      type: transaction.type,
      category: transaction.category?.name ?? 'Outros',
      transactionDate: transaction.transactionDate,
    }));

    const context = {
      summary: rule503020,
      subscriptions: saas,
      budgets_variance: variance,
      recent_transactions: transactions,
    };

    const prompt = `
      Atue como um Especialista em Financas Pessoais de alto nivel. Analise os seguintes dados do usuario:
      ${JSON.stringify(context, null, 2)}

      Com base nesses dados, gere de 2 a 4 insights financeiros curtos e impactantes para ajudar o usuario a melhorar sua vida financeira.
      O seu objetivo e ser didatico e pratico.

      Retorne APENAS um JSON no formato de lista abaixo:
      [{
        "title": "Titulo curto (maximo 40 caracteres)",
        "description": "Explicacao do insight e dica pratica (maximo 140 caracteres)",
        "savingsAmount": 0,
        "type": "saving"
      }]
    `;

    try {
      const { text: responseText, provider } = await aiAdapter.generate(prompt, { format: 'json' });
      this.logger?.info({ provider }, 'AI insights generated');

      const jsonContent = responseText.replace(/\`\`\`json|\`\`\`/g, '').trim();
      const insights = aiInsightPayloadSchema.parse(JSON.parse(jsonContent));

      await prisma.aiInsight.deleteMany({
        where: { userId },
      });

      const toInsert = insights.map((insight) => ({
        userId,
        title: insight.title,
        description: insight.description,
        savingsAmount: insight.savingsAmount || 0,
        type: insight.type || 'tip',
      }));

      await prisma.aiInsight.createMany({
        data: toInsert,
      });

      const data = await prisma.aiInsight.findMany({
        where: { userId },
      });

      return data.map((insight) => ({
        ...insight,
        savings_amount: Number(insight.savingsAmount),
        created_at: insight.createdAt,
      }));
    } catch (error) {
      this.logger?.error({ error }, 'Failed to generate AI insights');
      throw new Error('Falha ao gerar insights com IA');
    }
  }

  async getAIInsights(userId: string) {
    const data = await prisma.aiInsight.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return data.map((insight) => ({
      ...insight,
      savingsAmount: Number(insight.savingsAmount),
      createdAt: insight.createdAt,
    }));
  }

  async getOverview(userId: string, month: number, year: number) {
    const { startDate, endDate } = this.monthRange(year, month);

    const [periodTransactions, budgets, saasAnalysis] = await Promise.all([
      prisma.transaction.findMany({
        where: { userId, billingDate: { gte: startDate, lte: endDate } },
        select: {
          amount: true,
          type: true,
          account: true,
          category: { select: { id: true, name: true, ruleType: true } },
          subCategory: { select: { id: true, name: true, ruleType: true } },
        },
      }),
      prisma.budget.findMany({
        where: { userId, month, year },
        select: { monthlyLimit: true, category: { select: { id: true, name: true } } },
      }),
      this.getSaaSHunter(userId),
    ]);

    let totalSpent = 0;
    let totalIncome = 0;
    let essential = 0;
    let lifestyle = 0;
    let savings = 0;

    const categoryMap: Record<string, number> = {};
    const subcategoryMap: Record<string, { amount: number; category: string }> = {};
    const institutionMap: Record<string, number> = {};

    for (const transaction of periodTransactions) {
      const amount = Number(transaction.amount);

      if (transaction.type === 'income') {
        totalIncome += amount;
        continue;
      }

      totalSpent += amount;

      const ruleType = transaction.category?.ruleType ?? transaction.subCategory?.ruleType ?? null;
      if (ruleType === 'ESSENTIAL') {
        essential += amount;
      } else if (ruleType === 'FINANCIAL_GOALS') {
        savings += amount;
      } else {
        lifestyle += amount;
      }

      const category = transaction.category?.name ?? 'Outros';
      categoryMap[category] = (categoryMap[category] || 0) + amount;

      const subcategory = transaction.subCategory?.name;
      if (subcategory) {
        if (!subcategoryMap[subcategory]) subcategoryMap[subcategory] = { amount: 0, category };
        subcategoryMap[subcategory].amount += amount;
      }

      const institution = transaction.account || 'Nao informado';
      institutionMap[institution] = (institutionMap[institution] || 0) + amount;
    }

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
      savingsPercent: Math.round(savingsPercent * 10) / 10,
    };

    const essentialOk = essentialPercent <= 50;
    const lifestyleOk = lifestylePercent <= 30;
    const savingsOk = savingsPercent >= 20;
    const healthScore = (essentialOk ? 33 : Math.max(0, 33 - Math.round((essentialPercent - 50) / 2)))
      + (lifestyleOk ? 33 : Math.max(0, 33 - Math.round((lifestylePercent - 30) / 2)))
      + (savingsOk ? 34 : Math.max(0, Math.round((savingsPercent / 20) * 34)));

    const healthGoal = {
      score: Math.min(100, Math.max(0, healthScore)),
      status: healthScore >= 80 ? 'excellent' : healthScore >= 60 ? 'good' : healthScore >= 40 ? 'warning' : 'critical' as string,
      details: { essentialOk, lifestyleOk, savingsOk },
    };

    const budgetAccuracy = budgets.map((budget) => {
      const categoryName = budget.category?.name ?? 'Outros';
      const spent = categoryMap[categoryName] || 0;
      const limit = Number(budget.monthlyLimit);
      const remaining = limit - spent;
      return {
        category: categoryName,
        categoryId: budget.category?.id,
        budgetLimit: limit,
        actualSpent: Math.round(spent * 100) / 100,
        remaining: Math.round(remaining * 100) / 100,
        varianceAmount: Math.round(Math.abs(remaining) * 100) / 100,
        variancePercentage: limit > 0 ? Math.round((spent / limit) * 1000) / 10 : 0,
        isOverBudget: spent > limit,
      };
    });

    const spendingByCategory = Object.entries(categoryMap)
      .map(([category, amount]) => ({
        category,
        amount: Math.round(amount * 100) / 100,
        percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const topSubcategories = Object.entries(subcategoryMap)
      .map(([subcategory, { amount, category }]) => ({
        subcategory,
        category,
        amount: Math.round(amount * 100) / 100,
        percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10);

    const spendingByInstitution = Object.entries(institutionMap)
      .map(([institution, amount]) => ({
        institution,
        amount: Math.round(amount * 100) / 100,
        percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 1000) / 10 : 0,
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
      spendingByInstitution,
    };
  }
}
