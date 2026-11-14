import type { TransactionType } from '@prisma/client';
import { aiServiceClient, type AiCategory, type AiTransaction } from '../../lib/ai-service.client';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { merchantKey } from '../../lib/merchant-key';
import { categorizationRuleService, ruleKey, type CategorizationRuleService } from './categorization-rule.service';

export interface CategorizeInput {
  description: string;
  /** Em centavos. */
  amount: number;
  type: TransactionType;
  date?: string | null;
}

export interface CategorizeOutput {
  categoryId?: string;
  subCategoryId?: string;
  categoryName: string;
  subCategoryName?: string;
  confidence: number;
  /** `null` quando nada categorizou (sem acesso ao recurso): nao grava origem. */
  source: 'rule' | 'ai' | null;
}

type Deps = {
  rules: Pick<CategorizationRuleService, 'resolveMany' | 'touch' | 'upsert'>;
  ai: { categorize(userId: string, transactions: AiTransaction[], categories: AiCategory[]): Promise<Array<{ categoryId?: string; subCategoryId?: string; categoryName: string; subCategoryName?: string; confidence: number; source?: string }>> };
  gate: { hasFeatureAccess(userId: string, featureKey: string): Promise<boolean> };
};

// Com a sub, o importador resolve o par "Outros/Nao Classificado" em vez de rejeitar a linha.
const FALLBACK_SUBCATEGORY = 'Outros/Não Classificado';
const NOT_CATEGORIZED = (): CategorizeOutput => ({ categoryName: 'Outros', subCategoryName: FALLBACK_SUBCATEGORY, confidence: 0, source: null });

/**
 * Ordem de resolucao: regras do usuario -> IA (cache e blocos no ai-service). Tudo atras do
 * recurso `ai_categorization` (Pro/Familia). A categoria do banco (Pluggy) fica entre as duas
 * no fluxo de Open Finance, que chama `resolveRules` antes e `categorize` so para o restante.
 */
export class TransactionCategorizer {
  constructor(private readonly deps: Deps = {
    rules: categorizationRuleService,
    ai: aiServiceClient,
    gate: billingFeatureGateClient,
  }) {}

  async hasAccess(userId: string): Promise<boolean> {
    try {
      return await this.deps.gate.hasFeatureAccess(userId, FEATURE_KEYS.AI_CATEGORIZATION);
    } catch {
      return false;
    }
  }

  /** Regras aplicaveis, por indice. So considera categorias que o usuario ainda enxerga. */
  async resolveRules(userId: string, items: CategorizeInput[], categories: AiCategory[]): Promise<Map<number, CategorizeOutput>> {
    if (items.length === 0 || !(await this.hasAccess(userId))) return new Map();
    return this.applyRules(userId, items, categories);
  }

  /** Sem checar o recurso: quem chama ja checou (uma consulta ao billing por lote, nao varias). */
  private async applyRules(userId: string, items: CategorizeInput[], categories: AiCategory[]): Promise<Map<number, CategorizeOutput>> {
    const hits = new Map<number, CategorizeOutput>();

    const keys = items.map((item) => merchantKey(item.description));
    const rules = await this.deps.rules.resolveMany(
      userId,
      items.map((item, i) => ({ merchantKey: keys[i], type: item.type })),
    );
    if (rules.size === 0) return hits;

    const byId = new Map(categories.map((category) => [category.id, category]));
    const used = new Set<string>();

    items.forEach((item, i) => {
      const rule = keys[i] ? rules.get(ruleKey(item.type, keys[i])) : undefined;
      const category = rule && byId.get(rule.categoryId);
      if (!rule || !category) return;

      const sub = rule.subCategoryId ? byId.get(rule.subCategoryId) : undefined;
      used.add(rule.id);
      hits.set(i, {
        categoryId: category.id,
        categoryName: category.name,
        subCategoryId: sub?.id,
        subCategoryName: sub?.name,
        confidence: 1,
        source: 'rule',
      });
    });

    await this.deps.rules.touch([...used]).catch(() => undefined);
    return hits;
  }

  /**
   * Resultado alinhado a `items`. Nunca lanca: falha da IA vira "Outros" com confianca 0.
   * `useRules: false` quando as regras ja foram aplicadas antes (Open Finance).
   */
  async categorize(
    userId: string,
    items: CategorizeInput[],
    categories: AiCategory[],
    options: { useRules?: boolean } = {},
  ): Promise<CategorizeOutput[]> {
    if (items.length === 0) return [];
    if (!(await this.hasAccess(userId))) return items.map(NOT_CATEGORIZED);

    const outputs: Array<CategorizeOutput | undefined> = items.map(() => undefined);
    if (options.useRules !== false) {
      for (const [index, hit] of await this.applyRules(userId, items, categories)) outputs[index] = hit;
    }

    const pendingIndexes = outputs.flatMap((output, i) => (output ? [] : [i]));
    if (pendingIndexes.length > 0) {
      const results = await this.deps.ai.categorize(
        userId,
        pendingIndexes.map((i): AiTransaction => ({
          description: items[i].description,
          amount: items[i].amount,
          type: items[i].type,
          date: items[i].date,
        })),
        categories,
      );

      pendingIndexes.forEach((itemIndex, i) => {
        const result = results[i];
        // "Outros" de fallback (IA fora, prazo, resposta invalida) nao e uma categoria decidida:
        // sem ids, quem persiste so por id deixa a linha para uma nova tentativa, e o importador
        // ainda resolve o par pelo nome.
        const decided = result && result.source !== 'fallback';
        outputs[itemIndex] = result
          ? {
            categoryId: decided ? result.categoryId : undefined,
            subCategoryId: decided ? result.subCategoryId : undefined,
            categoryName: result.categoryName,
            subCategoryName: result.subCategoryName,
            confidence: result.confidence,
            source: 'ai',
          }
          : { categoryName: 'Outros', subCategoryName: FALLBACK_SUBCATEGORY, confidence: 0, source: 'ai' };
      });
    }

    return outputs as CategorizeOutput[];
  }

  /** O usuario escolheu esta categoria: lembra para o estabelecimento. `null` = nada aprendido. */
  async learn(
    userId: string,
    input: { description: string; type: TransactionType; categoryId: string; subCategoryId: string | null },
  ): Promise<{ merchantKey: string } | null> {
    return (await this.learnMany(userId, [input]))[0] ?? null;
  }

  /** Varias correcoes com uma unica checagem do recurso. Devolve so as que viraram regra. */
  async learnMany(
    userId: string,
    inputs: Array<{ description: string; type: TransactionType; categoryId: string; subCategoryId: string | null }>,
  ): Promise<Array<{ merchantKey: string }>> {
    const usable = inputs.flatMap((input) => {
      const key = merchantKey(input.description);
      return key ? [{ key, input }] : [];
    });
    if (usable.length === 0 || !(await this.hasAccess(userId))) return [];

    await Promise.all(usable.map(({ key, input }) => this.deps.rules.upsert(userId, {
      merchantKey: key,
      type: input.type,
      categoryId: input.categoryId,
      subCategoryId: input.subCategoryId,
    })));
    return usable.map(({ key }) => ({ merchantKey: key }));
  }
}

export const transactionCategorizer = new TransactionCategorizer();
