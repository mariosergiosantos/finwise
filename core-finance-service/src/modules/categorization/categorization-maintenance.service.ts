import { getInternalUserConsent } from '../../lib/auth-service.client';
import { merchantKey } from '../../lib/merchant-key';
import { prisma } from '../../lib/prisma';
import { CategoryService } from '../categories/category.service';
import { transactionCategorizer, type TransactionCategorizer } from './transaction-categorizer';

const DAY_MS = 24 * 60 * 60 * 1000;
const BACKFILL_KEYS_BATCH = 500;
const BACKFILL_MAX_BATCHES_PER_RUN = 10;
const MAX_USERS_PER_RUN = 20;
const MAX_ROWS_PER_USER = 100;
/** Depois disso a linha deixa de ser tentada: sem categoria, mas sem custo de IA recorrente. */
const UNCATEGORIZED_WINDOW_DAYS = 7;

type Deps = {
  categories: Pick<CategoryService, 'findAllForCategorization'>;
  categorizer: Pick<TransactionCategorizer, 'categorize' | 'hasAccess'>;
  consent(userId: string): Promise<{ aiProcessing?: boolean } | null>;
  now?: () => Date;
};

/**
 * Tarefas de fundo da categorizacao:
 * 1. `backfillMerchantKeys`: preenche a chave do estabelecimento das transacoes anteriores a
 *    feature (necessaria para "aplicar as semelhantes"). Linha sem chave utilizavel recebe '' e
 *    sai da fila. Pagina pela chave primaria (cursor): cada lote retoma de onde o anterior parou,
 *    sem reler as linhas ja preenchidas.
 * 2. `categorizeUncategorized`: transacoes conectadas dos ultimos dias que ficaram sem categoria
 *    (limite por rodada da sincronizacao, IA fora do ar, plano que mudou). Os usuarios sao
 *    percorridos em rodizio, e quem nao tem o recurso e pulado antes de gastar uma chamada de IA.
 */
export class CategorizationMaintenanceService {
  private readonly now: () => Date;
  private backfillCursor: string | undefined;
  private userCursor: string | undefined;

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

  async backfillMerchantKeys(batchSize = BACKFILL_KEYS_BATCH): Promise<number> {
    let filled = 0;

    for (let batch = 0; batch < BACKFILL_MAX_BATCHES_PER_RUN; batch++) {
      const rows = await prisma.transaction.findMany({
        where: { merchantKey: null, ...(this.backfillCursor ? { id: { gt: this.backfillCursor } } : {}) },
        orderBy: { id: 'asc' },
        select: { id: true, description: true },
        take: batchSize,
      });

      const idsByKey = new Map<string, string[]>();
      for (const row of rows) {
        const key = merchantKey(row.description);
        idsByKey.set(key, [...(idsByKey.get(key) ?? []), row.id]);
      }

      for (const [key, ids] of idsByKey) {
        await prisma.transaction.updateMany({ where: { id: { in: ids } }, data: { merchantKey: key } });
      }

      filled += rows.length;
      // Fim da fila: a proxima rodada recomeca do inicio e pega o que entrou sem chave nesse meio tempo.
      this.backfillCursor = rows.length < batchSize ? undefined : rows[rows.length - 1].id;
      if (!this.backfillCursor) break;
    }

    return filled;
  }

  async categorizeUncategorized(): Promise<number> {
    const since = new Date(this.now().getTime() - UNCATEGORIZED_WINDOW_DAYS * DAY_MS);
    const where = { source: 'open_finance' as const, categoryId: null, categoryLockedAt: null, createdAt: { gte: since } };

    const users = await prisma.transaction.findMany({
      where: { ...where, ...(this.userCursor ? { userId: { gt: this.userCursor } } : {}) },
      distinct: ['userId'],
      orderBy: { userId: 'asc' },
      select: { userId: true },
      take: MAX_USERS_PER_RUN,
    });
    // Rodizio: a proxima rodada segue do ultimo usuario; acabou a lista, recomeca.
    this.userCursor = users.length < MAX_USERS_PER_RUN ? undefined : users[users.length - 1].userId;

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
    if (!(await this.deps.categorizer.hasAccess(userId))) return 0;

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

      // Condicional: a IA pode demorar, e se o usuario categorizou nesse meio tempo a escolha dele vence.
      const result = await prisma.transaction.updateMany({
        where: { id: row.id, categoryId: null, categoryLockedAt: null },
        data: {
          categoryId: output.categoryId,
          subCategoryId: output.subCategoryId ?? null,
          categorySource: output.source,
          categoryConfidence: output.confidence,
        },
      });
      updated += result.count;
    }
    return updated;
  }
}
