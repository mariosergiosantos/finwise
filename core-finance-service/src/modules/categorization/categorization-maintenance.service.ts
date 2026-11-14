import { getInternalUserConsent } from '../../lib/auth-service.client';
import { merchantKey } from '../../lib/merchant-key';
import { prisma } from '../../lib/prisma';
import { CategoryService } from '../categories/category.service';
import { transactionCategorizer, type TransactionCategorizer } from './transaction-categorizer';

const DAY_MS = 24 * 60 * 60 * 1000;
const BACKFILL_KEYS_BATCH = 500;
const MAX_USERS_PER_RUN = 20;
const MAX_ROWS_PER_USER = 100;
/** Depois disso a linha deixa de ser tentada: sem categoria, mas sem custo de IA recorrente. */
const UNCATEGORIZED_WINDOW_DAYS = 7;

type Deps = {
  categories: Pick<CategoryService, 'findAllForCategorization'>;
  categorizer: Pick<TransactionCategorizer, 'categorize'>;
  consent(userId: string): Promise<{ aiProcessing?: boolean } | null>;
  now?: () => Date;
};

/**
 * Tarefas de fundo da categorizacao:
 * 1. `backfillMerchantKeys`: preenche a chave do estabelecimento das transacoes anteriores a
 *    feature (necessaria para "aplicar as semelhantes"). Linha sem chave utilizavel recebe '' e
 *    sai da fila.
 * 2. `categorizeUncategorized`: transacoes conectadas dos ultimos dias que ficaram sem categoria
 *    (limite por rodada da sincronizacao, IA fora do ar, plano que mudou).
 */
export class CategorizationMaintenanceService {
  private readonly now: () => Date;

  constructor(private readonly deps: Deps = {
    categories: new CategoryService(),
    categorizer: transactionCategorizer,
    consent: getInternalUserConsent,
  }) {
    this.now = deps.now ?? (() => new Date());
  }

  async runOnce(): Promise<{ keysFilled: number; categorized: number }> {
    const keysFilled = await this.backfillMerchantKeys();
    const categorized = await this.categorizeUncategorized();
    return { keysFilled, categorized };
  }

  async backfillMerchantKeys(limit = BACKFILL_KEYS_BATCH): Promise<number> {
    const rows = await prisma.transaction.findMany({
      where: { merchantKey: null },
      select: { id: true, description: true },
      take: limit,
    });

    const idsByKey = new Map<string, string[]>();
    for (const row of rows) {
      const key = merchantKey(row.description);
      idsByKey.set(key, [...(idsByKey.get(key) ?? []), row.id]);
    }

    for (const [key, ids] of idsByKey) {
      await prisma.transaction.updateMany({ where: { id: { in: ids } }, data: { merchantKey: key } });
    }

    return rows.length;
  }

  async categorizeUncategorized(): Promise<number> {
    const since = new Date(this.now().getTime() - UNCATEGORIZED_WINDOW_DAYS * DAY_MS);
    const where = { source: 'open_finance' as const, categoryId: null, categoryLockedAt: null, createdAt: { gte: since } };

    const users = await prisma.transaction.findMany({
      where,
      distinct: ['userId'],
      select: { userId: true },
      take: MAX_USERS_PER_RUN,
    });

    let categorized = 0;
    for (const { userId } of users) {
      try {
        categorized += await this.categorizeUser(userId, where);
      } catch (error) {
        console.warn('[CategorizationMaintenance] usuario ignorado:', error instanceof Error ? error.message : error);
      }
    }
    return categorized;
  }

  private async categorizeUser(userId: string, baseWhere: object): Promise<number> {
    const consent = await this.deps.consent(userId);
    if (consent && consent.aiProcessing === false) return 0;

    const rows = await prisma.transaction.findMany({
      where: { ...baseWhere, userId },
      orderBy: { createdAt: 'asc' },
      take: MAX_ROWS_PER_USER,
    });
    if (rows.length === 0) return 0;

    const outputs = await this.deps.categorizer.categorize(
      userId,
      rows.map((row) => ({
        description: row.description,
        amount: Math.round(Number(row.amount) * 100),
        type: row.type,
        date: row.transactionDate.toISOString().slice(0, 10),
      })),
      await this.deps.categories.findAllForCategorization(userId),
    );

    let updated = 0;
    for (const [index, output] of outputs.entries()) {
      const row = rows[index];
      if (!row || !output.categoryId || !output.source) continue;

      await prisma.transaction.update({
        where: { id: row.id },
        data: {
          categoryId: output.categoryId,
          subCategoryId: output.subCategoryId ?? null,
          categorySource: output.source,
          categoryConfidence: output.confidence,
        },
      });
      updated++;
    }
    return updated;
  }
}
