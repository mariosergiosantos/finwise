import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { assertCategoryOwnedBy } from '../../lib/category-ownership';
import { asScope, selfScope, type DataScope } from '../../lib/data-scope';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { prisma } from '../../lib/prisma';
import { todayInBrazil } from '../../lib/recurrence';
import { findEffectiveBudgets, pickEffectiveBudgets, versionsUpTo } from './effective-budgets';

type BudgetWithCategory = Awaited<ReturnType<typeof prisma.budget.findMany>>[number] & {
  category: { id: string; name: string } | null;
};

export interface MappedBudget {
  id: string;
  userId: string;
  categoryId: string;
  monthlyLimit: number;
  month: number;
  year: number;
  sharedWithFamily: boolean;
  category: { id: string; name: string } | null;
}

export interface LimitReachedResult {
  limitReached: true;
  current: number;
  limit: number;
  featureKey: string;
}

function mapBudget(budget: BudgetWithCategory): MappedBudget {
  return { ...budget, monthlyLimit: Number(budget.monthlyLimit) };
}

/** Mes e ano de hoje no fuso do Brasil (o servidor roda em UTC: entre 21h e 23h59 do ultimo dia ja seria o mes seguinte). */
function currentMonthYear(now = new Date()): { month: number; year: number } {
  const today = todayInBrazil(now);
  return { month: today.getUTCMonth() + 1, year: today.getUTCFullYear() };
}

/** Mes como numero sequencial (ano * 12 + mes), para comparar e percorrer meses. */
function monthIndex(month: number, year: number): number {
  return year * 12 + month;
}

export class BudgetService {
  /**
   * Orcamentos vigentes no mes (padrao: o atual): um por categoria, ja resolvido. O cliente nao
   * precisa mais escolher entre as linhas de meses diferentes da mesma categoria.
   */
  async list(userIdOrScope: string | DataScope, month?: number, year?: number): Promise<MappedBudget[]> {
    const current = currentMonthYear();
    const budgets = await findEffectiveBudgets(asScope(userIdOrScope), month ?? current.month, year ?? current.year);

    return budgets.map(mapBudget);
  }

  /**
   * Define o limite da categoria a partir do mes: vale para ele e para os seguintes, ate mudar.
   * Os meses anteriores guardam o limite que tinham. Editar a categoria que ja tem orcamento nao
   * consome o limite do plano; so a categoria nova consome.
   */
  async upsert(
    userId: string,
    data: {
      categoryId: string;
      monthlyLimit: number;
      month?: number | null;
      year?: number | null;
      sharedWithFamily?: boolean;
    },
  ): Promise<MappedBudget | LimitReachedResult> {
    await assertCategoryOwnedBy(userId, [data.categoryId]);

    const current = currentMonthYear();
    const budgetMonth = data.month ?? current.month;
    const budgetYear = data.year ?? current.year;

    // Todas as versoes do usuario, futuras inclusive, da mais nova para a mais antiga (o que
    // `pickEffectiveBudgets` espera). A nova versao alcanca ate o mais tardio entre o mes pedido, o
    // atual e a versao mais nova que ele ja tem: um orcamento criado para um mes futuro tambem
    // ocupa o limite naquele mes.
    const targetIndex = monthIndex(budgetMonth, budgetYear);
    const rows = await prisma.budget.findMany({
      where: { userId },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
      include: { category: { select: { id: true, name: true } } },
    });
    const lastIndex = Math.max(
      targetIndex,
      monthIndex(current.month, current.year),
      ...rows.map((row) => monthIndex(row.month, row.year)),
    );
    const effectiveAt = (index: number) =>
      pickEffectiveBudgets(rows.filter((row) => monthIndex(row.month, row.year) <= index), selfScope(userId));

    const previous = effectiveAt(targetIndex).find((budget) => budget.categoryId === data.categoryId);

    if (!previous) {
      const limitReached = await this.budgetsLimitReached(userId, data.categoryId, rows, targetIndex, lastIndex, effectiveAt);
      if (limitReached) return limitReached;
    }

    const budget = await prisma.budget.upsert({
      where: {
        userId_categoryId_month_year: {
          userId,
          categoryId: data.categoryId,
          month: budgetMonth,
          year: budgetYear,
        },
      },
      update: {
        monthlyLimit: data.monthlyLimit,
        active: true,
        ...(data.sharedWithFamily !== undefined ? { sharedWithFamily: data.sharedWithFamily } : {}),
      },
      create: {
        userId,
        categoryId: data.categoryId,
        monthlyLimit: data.monthlyLimit,
        month: budgetMonth,
        year: budgetYear,
        // Versao nova herda o compartilhamento da anterior: sem isso, editar o limite num mes
        // novo tornava o orcamento privado sem a pessoa pedir.
        sharedWithFamily: data.sharedWithFamily ?? previous?.sharedWithFamily ?? false,
      },
      include: { category: true },
    });

    return mapBudget(budget);
  }

  /**
   * A categoria nova passa a valer do mes pedido em diante, ate a proxima versao dela (ou ate o mais
   * tardio entre hoje e a versao mais nova do usuario). O limite `budgets_active` vale em cada um
   * desses meses: antes so o mes pedido era contado, entao criar em meses passados (vazios) ou antes
   * de versoes futuras burlava o limite do plano (BIL-05).
   */
  private async budgetsLimitReached(
    userId: string,
    categoryId: string,
    rows: Array<{ categoryId: string; month: number; year: number }>,
    targetIndex: number,
    lastIndex: number,
    effectiveAt: (index: number) => Array<{ categoryId: string }>,
  ): Promise<LimitReachedResult | null> {
    const budgetLimit = await billingFeatureGateClient.getFeatureLimit(userId, FEATURE_KEYS.BUDGETS_ACTIVE);
    if (budgetLimit === undefined || budgetLimit === null) return null;

    const nextVersionIndex = rows
      .filter((row) => row.categoryId === categoryId)
      .map((row) => monthIndex(row.month, row.year))
      .filter((index) => index > targetIndex)
      .reduce((min, index) => Math.min(min, index), Infinity);
    const reachIndex = Math.min(lastIndex, nextVersionIndex - 1);

    for (let index = targetIndex; index <= reachIndex; index += 1) {
      const effective = effectiveAt(index);
      if (effective.length >= budgetLimit) {
        return {
          limitReached: true,
          current: effective.length,
          limit: budgetLimit,
          featureKey: FEATURE_KEYS.BUDGETS_ACTIVE,
        };
      }
    }

    return null;
  }

  /**
   * Exclui o orcamento a partir do mes atual. Os meses passados continuam com o limite que
   * tinham: se ha versao anterior, a exclusao vira uma versao `active = false` em vez de apagar.
   */
  async delete(userId: string, id: string): Promise<{ ok: true } | { notFound: true }> {
    const row = await prisma.budget.findFirst({ where: { id, userId } });
    if (!row) return { notFound: true };

    const current = currentMonthYear();
    const rowIndex = row.year * 12 + row.month;
    const currentIndex = current.year * 12 + current.month;

    // Versao futura: some por completo. Mais antiga que o mes atual: ela e a vigente, entao a
    // exclusao vira uma versao `active = false` no mes atual (abaixo).
    if (rowIndex > currentIndex) {
      await prisma.budget.delete({ where: { id: row.id } });
      return { ok: true };
    }

    // Do mes atual: se nao ha nada antes dela, nao ha historico a preservar e a linha some.
    if (rowIndex === currentIndex) {
      const earlierVersions = await prisma.budget.count({
        where: { userId, categoryId: row.categoryId, ...versionsUpTo(current.month, current.year), NOT: { id: row.id } },
      });

      if (earlierVersions === 0) {
        await prisma.budget.delete({ where: { id: row.id } });
        return { ok: true };
      }
    }

    // Versao antiga que ja foi substituida por outra mais nova nao e mais o orcamento vigente:
    // nao ha o que excluir (e repetir o pedido nao deve parecer sucesso).
    if (rowIndex < currentIndex) {
      const newerVersions = await prisma.budget.count({
        where: {
          userId,
          categoryId: row.categoryId,
          ...versionsUpTo(current.month, current.year),
          AND: [{ OR: [{ year: { gt: row.year } }, { year: row.year, month: { gt: row.month } }] }],
        },
      });

      if (newerVersions > 0) return { notFound: true };
    }

    await prisma.budget.upsert({
      where: {
        userId_categoryId_month_year: {
          userId,
          categoryId: row.categoryId,
          month: current.month,
          year: current.year,
        },
      },
      update: { active: false },
      create: {
        userId,
        categoryId: row.categoryId,
        monthlyLimit: row.monthlyLimit,
        month: current.month,
        year: current.year,
        sharedWithFamily: row.sharedWithFamily,
        active: false,
      },
    });

    return { ok: true };
  }
}

export const budgetService = new BudgetService();
