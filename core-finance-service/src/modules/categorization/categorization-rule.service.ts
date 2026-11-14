import type { Prisma, TransactionType } from '@prisma/client';
import { prisma } from '../../lib/prisma';

export type Rule = {
  id: string;
  merchantKey: string;
  type: TransactionType;
  categoryId: string;
  subCategoryId: string | null;
};

export type SimilarTarget = { categoryId: string; subCategoryId: string | null };

export const ruleKey = (type: string, merchantKey: string) => `${type}|${merchantKey}`;

/**
 * Regras aprendidas do usuario ("este estabelecimento vai nesta categoria"). Sempre escopadas
 * por userId. Transacoes definidas pelo proprio usuario (`categorySource = user`) nunca sao
 * sobrescritas por regra.
 */
export class CategorizationRuleService {
  /** Uma consulta por lote; indexa por `tipo|chave`. */
  async resolveMany(userId: string, items: Array<{ merchantKey: string; type: TransactionType }>): Promise<Map<string, Rule>> {
    const keys = [...new Set(items.map((item) => item.merchantKey).filter(Boolean))];
    if (keys.length === 0) return new Map();

    const rules = await prisma.categorizationRule.findMany({ where: { userId, merchantKey: { in: keys } } });
    return new Map(rules.map((rule) => [ruleKey(rule.type, rule.merchantKey), rule]));
  }

  async upsert(userId: string, rule: Omit<Rule, 'id'>): Promise<void> {
    await prisma.categorizationRule.upsert({
      where: { userId_merchantKey_type: { userId, merchantKey: rule.merchantKey, type: rule.type } },
      create: { userId, ...rule },
      update: { categoryId: rule.categoryId, subCategoryId: rule.subCategoryId },
    });
  }

  /** Registra o uso das regras aplicadas num lote. */
  async touch(ruleIds: string[]): Promise<void> {
    if (ruleIds.length === 0) return;
    await prisma.categorizationRule.updateMany({
      where: { id: { in: ruleIds } },
      data: { hits: { increment: 1 }, lastAppliedAt: new Date() },
    });
  }

  /** Semelhantes que mudariam: mesmo estabelecimento e tipo, com outra categoria e nao escolhidos pelo usuario. */
  private similarWhere(userId: string, merchantKey: string, type: TransactionType, excludeId: string, target: SimilarTarget): Prisma.TransactionWhereInput {
    const differs: Prisma.TransactionWhereInput[] = [{ categoryId: null }, { categoryId: { not: target.categoryId } }];
    if (target.subCategoryId) differs.push({ subCategoryId: null }, { subCategoryId: { not: target.subCategoryId } });

    return {
      userId,
      merchantKey,
      type,
      id: { not: excludeId },
      OR: differs,
      AND: [
        // Nunca sobrescreve o que o usuario definiu: origem `user`, trava de categoria (conectadas)
        // e lancamentos manuais anteriores a esta feature (origem nula, mas escolhidos por ele).
        { categoryLockedAt: null },
        { OR: [{ categorySource: { in: ['ai', 'rule', 'provider'] } }, { categorySource: null, source: 'open_finance' }] },
      ],
    };
  }

  countSimilar(userId: string, merchantKey: string, type: TransactionType, excludeId: string, target: SimilarTarget): Promise<number> {
    return prisma.transaction.count({ where: this.similarWhere(userId, merchantKey, type, excludeId, target) });
  }

  async applyToSimilar(userId: string, merchantKey: string, type: TransactionType, excludeId: string, target: SimilarTarget): Promise<number> {
    const result = await prisma.transaction.updateMany({
      where: this.similarWhere(userId, merchantKey, type, excludeId, target),
      data: {
        categoryId: target.categoryId,
        subCategoryId: target.subCategoryId,
        categorySource: 'rule',
        categoryConfidence: 1,
      },
    });
    return result.count;
  }
}

export const categorizationRuleService = new CategorizationRuleService();
