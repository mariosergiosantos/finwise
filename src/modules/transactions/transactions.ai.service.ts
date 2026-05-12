import { aiAdapter } from "../../lib/ai-adapter";
import { prisma } from "../../lib/prisma";
import { Logged } from "../../lib/logger.decorator";
import type { ContextualLogger } from "../../lib/logger";
import { transactionCacheService, type CacheSource } from "../../lib/transaction-cache.service";
import { z } from "zod";


export interface CategorizationResult {
  categoryId?: string;
  categoryName: string;
  subCategoryId?: string;
  subCategoryName?: string;
  confidence: number;
  source?: CacheSource;
}

export interface ExtractedTransaction {
  description: string;
  amount: number;
  date?: string;
}

export interface ExistingCategory {
  id: string;
  name: string;
  parent_id?: string | null;
}

type CategoryMaps = {
  byId: Map<string, ExistingCategory>;
  mainCatByName: Map<string, ExistingCategory>;
  subCatByKey: Map<string, ExistingCategory>;
  fallbackCategory?: ExistingCategory;
  fallbackSubCategory?: ExistingCategory;
};

export interface CategorizedResult extends CategorizationResult {
  description: string;
  amount: number;
  date?: string;
  type?: 'expense' | 'income';
}

const extractedTransactionsSchema = z.array(z.object({
  description: z.string().min(1),
  amount: z.number(),
  date: z.string().nullable().optional(),
}));

const aiCategorizationSchema = z.object({
  categoryId: z.string().nullable().optional(),
  categoryName: z.string().min(1).default('Outros'),
  subCategoryId: z.string().nullable().optional(),
  subCategoryName: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).default(0),
});

const batchCategorizationSchema = z.array(aiCategorizationSchema.extend({
  index: z.number().int().nonnegative(),
}));

const companyInfoSchema = z.object({
  nome: z.string().min(1),
  cnpj: z.string().optional().default(''),
  cnae: z.string().min(1),
});

@Logged('TransactionAI')
export class TransactionAIService {
  private logger!: ContextualLogger;

  /**
   * Extrai uma lista de transações a partir de um texto bruto de extrato (PDF/CSV).
   */
  async extractTransactionsFromText(text: string): Promise<ExtractedTransaction[]> {
    const prompt = `
      Você é um assistente financeiro especialista em extração de dados.
      Sua tarefa é extrair todas as transações financeiras do texto abaixo, que pode ser de um extrato bancário ou fatura.

      Texto do Extrato:
      "${text}"

      Instruções GERAIS:
      1. Extraia a descrição clara da transação.
      2. Extraia o valor numérico. IMPORTANTE: Valores que representam GASTOS/SAÍDAS devem ser NEGATIVOS. Valores que representam GANHOS/ENTRADAS devem ser POSITIVOS.
      3. Extraia a data da transação se disponível (formato YYYY-MM-DD). Se não houver ano no texto, assuma ${new Date().getFullYear()}.
      4. Você DEVE retornar EXATAMENTE um array JSON de objetos no formato:
      [
        {
          "description": "string",
          "amount": number (ex: -150.50),
          "date": "string ou null"
        }
      ]
      Não adicione texto explicativo, apenas o array JSON.
    `;

    try {
      const { text: responseText, provider, durationMs } = await aiAdapter.generate(prompt, { format: 'json' });
      this.logger?.info({ provider, durationMs }, `Transactions extracted via provider: ${provider}`);


      const jsonStart = responseText.indexOf('[');
      const jsonEnd = responseText.lastIndexOf(']');

      if (jsonStart === -1 || jsonEnd === -1) {
        throw new Error("Resposta da IA para extração não contém um array JSON válido.");
      }

      const jsonStr = responseText.substring(jsonStart, jsonEnd + 1);
      const parsed = extractedTransactionsSchema.safeParse(JSON.parse(jsonStr));
      if (!parsed.success) {
        this.logger?.warn({ issues: parsed.error.issues }, "Invalid AI extraction payload");
        return [];
      }

      return parsed.data.map(t => ({
        description: t.description,
        amount: t.amount,
        date: t.date ?? undefined,
      }));
    } catch (error) {
      this.logger?.error({ error }, "Error extracting transactions via AI");
      return [];
    }
  }

  /**
   * Busca no histórico de transações do usuário se já existe uma classificação para este estabelecimento.
   * Prioriza dados históricos para manter a consistência.
   */
  async findHistoricalMatch(userId: string, description: string): Promise<CategorizationResult | null> {
    const normalizedDescription = description
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .trim()
      .toUpperCase();

    if (!normalizedDescription) return null;

    const data = await prisma.transaction.findFirst({
      where: {
        userId,
        description: {
          contains: normalizedDescription,
          mode: 'insensitive',
        }
      },
      select: { category: { select: { name: true } }, subCategory: { select: { name: true } } },
      orderBy: { createdAt: 'desc' }
    });

    if (!data) {
      return null;
    }

    if (data.category) {
      this.logger?.debug({ category: data.category.name }, `Historical match found`);
      return {
        categoryName: data.category.name,
        subCategoryName: data.subCategory?.name ?? undefined,
        confidence: 1.0
      };
    }

    return null;
  }

  // ─── PRIVATE HELPERS ────────────────────────────────────────────────────────

  /** Melhoria 3: Constrói Maps O(1) para resolução de categorias por nome. */
  private normalizeCategoryName(value?: string | null) {
    return value
      ?.trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase() ?? '';
  }

  private buildCategoryMaps(categories: ExistingCategory[]): CategoryMaps {
    const byId = new Map(categories.map(c => [c.id, c]));
    const mainCatByName = new Map(
      categories.filter(c => !c.parent_id).map(c => [this.normalizeCategoryName(c.name), c])
    );
    const subCatByKey = new Map(
      categories.filter(c => c.parent_id).map(c => [`${this.normalizeCategoryName(c.name)}::${c.parent_id}`, c])
    );
    const fallbackCategory = mainCatByName.get(this.normalizeCategoryName('Outros'));
    const fallbackSubCategory = fallbackCategory
      ? subCatByKey.get(`${this.normalizeCategoryName('Outros/Não Classificado')}::${fallbackCategory.id}`)
        ?? categories.find(c => c.parent_id === fallbackCategory.id)
      : undefined;

    return { byId, mainCatByName, subCatByKey, fallbackCategory, fallbackSubCategory };
  }

  /** Melhoria 3: Resolve IDs de categoria/subcategoria via Maps O(1). */
  private resolveCategoryIds(
    categoryName: string,
    subCategoryName: string,
    maps: CategoryMaps
  ): { categoryId?: string; subCategoryId?: string } {
    const cat = maps.mainCatByName.get(this.normalizeCategoryName(categoryName));
    if (!cat) return {};
    const subCat = maps.subCatByKey.get(`${this.normalizeCategoryName(subCategoryName)}::${cat.id}`);
    return { categoryId: cat.id, subCategoryId: subCat?.id };
  }

  private ensureValidCategoryPair(
    result: CategorizationResult,
    maps: CategoryMaps
  ): CategorizationResult & { categoryName: string; subCategoryName: string } {
    const categoryById = result.categoryId ? maps.byId.get(result.categoryId) : undefined;
    let category = categoryById && !categoryById.parent_id
      ? categoryById
      : maps.mainCatByName.get(this.normalizeCategoryName(result.categoryName));

    const subCategoryById = result.subCategoryId ? maps.byId.get(result.subCategoryId) : undefined;
    let subCategory = subCategoryById?.parent_id === category?.id
      ? subCategoryById
      : undefined;

    if (!subCategory && category) {
      subCategory = maps.subCatByKey.get(`${this.normalizeCategoryName(result.subCategoryName)}::${category.id}`);
    }

    if ((!category || !subCategory) && maps.fallbackCategory && maps.fallbackSubCategory) {
      category = maps.fallbackCategory;
      subCategory = maps.fallbackSubCategory;
    }

    return {
      ...result,
      categoryId: category?.id,
      categoryName: category?.name ?? result.categoryName,
      subCategoryId: subCategory?.id,
      subCategoryName: subCategory?.name ?? result.subCategoryName ?? 'Outros/Não Classificado',
    };
  }

  /** Melhoria 4: Pré-computa a string de categorias para reutilização nos prompts. */
  private buildDirectCategorizationBlock(categories: ExistingCategory[]): string {
    const mainCategories = categories.filter(c => !c.parent_id);
    const subCategories = categories.filter(c => c.parent_id);
    return `Categorias Pai disponíveis (USE APENAS ESTAS):
${mainCategories.map(c => `- ${c.name} (ID: ${c.id})`).join('\n')}

Subcategorias disponíveis (USE APENAS ESTAS):
${subCategories.map(s => {
      const parent = mainCategories.find(m => m.id === s.parent_id);
      return `- ${s.name} (ID: ${s.id}, Categoria Pai: ${parent?.name || 'Desconhecida'})`;
    }).join('\n')}`;
  }

  /**
   * Melhoria 1: Categoriza múltiplas transações em uma única chamada de IA.
   * Retorna Map vazio em caso de falha (fallback para chamadas individuais).
   */
  private async categorizeWithBatchPrompt(
    transactions: ExtractedTransaction[],
    categoryBlock: string,
    categoryMaps: CategoryMaps
  ): Promise<Map<string, CategorizationResult>> {
    if (transactions.length === 0) return new Map();

    const prompt = `
      Você é um Especialista em Classificação Transacional Financeira, focado em alta precisão e padronização de dados bancários.
      Sua tarefa é categorizar MÚLTIPLAS transações financeiras em uma única resposta.

      ${categoryBlock}

      DIRETRIZES DE OPERAÇÃO:
      1. Categorize cada transação usando APENAS as categorias fornecidas acima.
      2. RESTRIÇÃO DE SEGURANÇA: NÃO invente categorias fora da lista fornecida.
      3. Se a transação for ambígua ou o estabelecimento for desconhecido, utilize "Outros" e "Outros/Não Classificado".
      4. Você DEVE retornar EXATAMENTE um array JSON com um objeto por transação na ordem dos índices:
      [
        {
          "index": number,
          "categoryId": "UUID exato da categoria escolhida",
          "categoryName": "string",
          "subCategoryId": "UUID exato da subcategoria escolhida",
          "subCategoryName": "string",
          "confidence": number (de 0 a 1)
        }
      ]
      Não adicione texto explicativo, apenas o array JSON.

      Transações para categorizar:
      ${JSON.stringify(transactions.map((t, i) => ({
      index: i,
      description: t.description,
      amount: (t.amount / 100).toFixed(2)
    })), null, 2)}
    `;

    try {
      const { text: responseText, provider, durationMs } = await aiAdapter.generate(prompt, { format: 'json' });
      this.logger?.info({ provider, durationMs, count: transactions.length }, 'Batch AI prompt completed');

      const jsonStart = responseText.indexOf('[');
      const jsonEnd = responseText.lastIndexOf(']');
      if (jsonStart === -1 || jsonEnd === -1) throw new Error('No JSON array in batch AI response');

      const parsed = batchCategorizationSchema.safeParse(
        JSON.parse(responseText.substring(jsonStart, jsonEnd + 1))
      );
      if (!parsed.success) {
        this.logger?.warn({ issues: parsed.error.issues }, 'Invalid batch AI payload');
        return new Map();
      }

      const resultMap = new Map<string, CategorizationResult>();
      for (const item of parsed.data) {
        const trans = transactions[item.index];
        if (trans) {
          const rawResult = {
            categoryId: item.categoryId ?? undefined,
            categoryName: item.categoryName || 'Outros',
            subCategoryId: item.subCategoryId ?? undefined,
            subCategoryName: item.subCategoryName || 'Outros/Não Classificado',
            confidence: item.confidence ?? 0,
            source: 'ai_generated' as const,
          };
          resultMap.set(trans.description, this.ensureValidCategoryPair(rawResult, categoryMaps));
        }
      }
      return resultMap;
    } catch (error) {
      this.logger?.warn({ error, count: transactions.length }, 'Batch AI prompt failed, falling back to individual calls');
      return new Map();
    }
  }

  // ─── PUBLIC METHODS ──────────────────────────────────────────────────────────

  /**
   * Categoriza um lote de transações usando esquema híbrido de cache em camadas:
   * 1. Cache de lote em memória (duplicatas no mesmo upload)
   * 2. Histórico no banco de dados (classificações anteriores do usuário)
   * 3. CompanyIntelligence pré-carregado em lote (evita N queries individuais)
   * 4. Prompt de IA em lote para todas as transações novas (1 chamada para N transações)
   * 5. Chamadas individuais de IA como fallback (se o prompt em lote falhar)
   */
  async categorizeTransactionsBatch(
    transactions: ExtractedTransaction[],
    userId: string,
    _unused: unknown,
    categories: ExistingCategory[]
  ): Promise<CategorizedResult[]> {
    const startTime = performance.now();
    const results: CategorizedResult[] = [];
    const batchCache = new Map<string, { categoryName: string; subCategoryName: string; categoryId?: string; subCategoryId?: string }>();

    // Melhoria 3: Maps O(1) para resolução de IDs de categoria
    const categoryMaps = this.buildCategoryMaps(categories);

    // Melhoria 4: String de categorias pré-computada para reutilização em todos os prompts
    const categoryBlock = this.buildDirectCategorizationBlock(categories);

    const uniqueDescriptions = Array.from(new Set(transactions.map(t => t.description)));

    this.logger?.info(
      { totalTransactions: transactions.length, uniqueDescriptions: uniqueDescriptions.length, descriptions: uniqueDescriptions.slice(0, 3) },
      'Starting batch categorization'
    );

    // Carrega histórico do usuário em uma única query
    const historicalData = await prisma.transaction.findMany({
      where: { userId, description: { in: uniqueDescriptions } },
      select: {
        description: true,
        category: { select: { name: true } },
        subCategory: { select: { name: true } },
      },
      orderBy: { transactionDate: 'desc' }
    });

    const historyMap = new Map<string, { categoryName: string; subCategoryName: string }>();
    for (const item of historicalData) {
      if (!historyMap.has(item.description) && item.category) {
        historyMap.set(item.description, {
          categoryName: item.category.name,
          subCategoryName: item.subCategory?.name ?? 'Geral'
        });
      }
    }

    // Melhoria 2: Pré-carrega CompanyIntelligence em lote (evita N queries individuais no loop)
    const descriptionsNeedingAI = uniqueDescriptions.filter(d => !historyMap.has(d));
    const sanitizedForIntel = descriptionsNeedingAI.map(d => this.sanitizeData(d));
    const preloadedIntel = await prisma.companyIntelligence.findMany({
      where: { rawDescription: { in: sanitizedForIntel } }
    });
    const intelligenceMap = new Map(preloadedIntel.map(i => [i.rawDescription, i]));

    this.logger?.info(
      {
        historicalHits: historyMap.size,
        intelligencePreloaded: intelligenceMap.size,
        candidatesForBatchAI: descriptionsNeedingAI.length - intelligenceMap.size
      },
      'Pre-load phase completed'
    );

    // Melhoria 1: Envia todas as transações novas para IA em uma única chamada
    const uniqueTransForBatchAI = descriptionsNeedingAI
      .filter(d => !intelligenceMap.has(d))
      .map(d => transactions.find(t => t.description === d)!)
      .filter(Boolean);

    const batchAIResults = await this.categorizeWithBatchPrompt(uniqueTransForBatchAI, categoryBlock, categoryMaps);

    // Loop principal — a maioria das transações já tem resultado pré-computado
    let aiCallsCount = 0;
    let cacheHitsCount = 0;
    let historyHitsCount = 0;
    let intelligenceHitsCount = 0;
    let batchAIHitsCount = 0;

    for (const trans of transactions) {
      let categoryName = 'Outros';
      let subCategoryName = 'Geral';
      let categoryId: string | undefined;
      let subCategoryId: string | undefined;
      let confidence = 1.0;

      // 1. Cache de lote (mesma descrição no mesmo upload)
      if (batchCache.has(trans.description)) {
        const cached = batchCache.get(trans.description)!;
        ({ categoryName, subCategoryName, categoryId, subCategoryId } = cached);
        cacheHitsCount++;
        this.logger?.info({ description: trans.description, categoryName, source: 'batch-cache' }, 'Transaction categorized from BATCH CACHE');
      }
      // 2. Histórico do banco de dados
      else if (historyMap.has(trans.description)) {
        const historical = historyMap.get(trans.description)!;
        ({ categoryName, subCategoryName } = historical);
        historyHitsCount++;
        ({ categoryId, subCategoryId, categoryName, subCategoryName } = this.ensureValidCategoryPair(
          { categoryName, subCategoryName, confidence },
          categoryMaps
        ));
        batchCache.set(trans.description, { categoryName, subCategoryName, categoryId, subCategoryId });
        this.logger?.info({ description: trans.description, categoryName, source: 'history' }, 'Transaction categorized from HISTORICAL DATA');
      }
      // 3. CompanyIntelligence pré-carregado
      else if (intelligenceMap.has(this.sanitizeData(trans.description))) {
        const intel = intelligenceMap.get(this.sanitizeData(trans.description))!;
        categoryName = intel.category;
        subCategoryName = intel.subCategory || 'Geral';
        confidence = Number(intel.confidence);
        intelligenceHitsCount++;
        ({ categoryId, subCategoryId, categoryName, subCategoryName } = this.ensureValidCategoryPair(
          { categoryName, subCategoryName, confidence },
          categoryMaps
        ));
        batchCache.set(trans.description, { categoryName, subCategoryName, categoryId, subCategoryId });

        const cleanDesc = this.sanitizeData(trans.description);
        const hash = transactionCacheService.generateHash(cleanDesc);
        transactionCacheService.save(hash, cleanDesc, categoryName, subCategoryName, confidence)
          .catch(err => this.logger?.warn({ err }, 'Failed to save intelligence hit to TransactionCache'));

        this.logger?.info({ description: trans.description, categoryName, confidence }, 'Transaction categorized from pre-loaded COMPANY INTELLIGENCE');
      }
      // 4. Resultado do prompt em lote de IA
      else if (batchAIResults.has(trans.description)) {
        const aiResult = batchAIResults.get(trans.description)!;
        categoryName = aiResult.categoryName;
        subCategoryName = aiResult.subCategoryName || 'Geral';
        confidence = aiResult.confidence;

        ({ categoryId, subCategoryId, categoryName, subCategoryName } = this.ensureValidCategoryPair(
          { ...aiResult, categoryName, subCategoryName, confidence },
          categoryMaps
        ));

        batchAIHitsCount++;
        batchCache.set(trans.description, { categoryName, subCategoryName, categoryId, subCategoryId });

        const cleanDesc = this.sanitizeData(trans.description);
        const hash = transactionCacheService.generateHash(cleanDesc);
        transactionCacheService.save(hash, cleanDesc, categoryName, subCategoryName, confidence)
          .catch(err => this.logger?.warn({ err }, 'Failed to save batch AI result to TransactionCache'));

        this.logger?.info({ description: trans.description, categoryName, confidence }, 'Transaction categorized from BATCH AI');
      }
      // 5. Fallback: chamada individual de IA (quando o prompt em lote falhou)
      else {
        this.logger?.info({ description: trans.description }, 'Calling individual AI (batch AI fallback)');
        const aiResult = await this.categorizeTransaction(trans.description, trans.amount, categories, categoryBlock);
        categoryName = aiResult.categoryName;
        subCategoryName = aiResult.subCategoryName || 'Geral';
        confidence = aiResult.confidence;
        ({ categoryId, subCategoryId, categoryName, subCategoryName } = this.ensureValidCategoryPair(
          { ...aiResult, categoryName, subCategoryName, confidence },
          categoryMaps
        ));
        aiCallsCount++;
        batchCache.set(trans.description, { categoryName, subCategoryName, categoryId, subCategoryId });
      }

      const transactionType: 'income' | 'expense' = (trans as any).type || (trans.amount >= 0 ? 'income' : 'expense');
      results.push({
        ...trans,
        categoryName,
        subCategoryName,
        categoryId,
        subCategoryId,
        confidence,
        type: transactionType,
      });
    }

    this.logger?.info(
      {
        totalTransactions: transactions.length,
        batchAIHits: batchAIHitsCount,
        individualAICalls: aiCallsCount,
        intelligenceHits: intelligenceHitsCount,
        cacheHitCount: cacheHitsCount,
        historyHitCount: historyHitsCount,
        totalOptimized: cacheHitsCount + historyHitsCount + intelligenceHitsCount + batchAIHitsCount,
        optimizationPercentage: transactions.length > 0
          ? Math.round(((cacheHitsCount + historyHitsCount + intelligenceHitsCount + batchAIHitsCount) / transactions.length) * 100)
          : 0,
        totalDurationMs: Math.round(performance.now() - startTime)
      },
      '✅ OPTIMIZATION SUMMARY: Batch categorization completed'
    );

    return results;
  }

  /**
   * Categoriza uma única transação com fallback em cadeia:
   * cache exato → cache fuzzy → IA direta → CNAE fallback.
   * Aceita categoryPromptBlock pré-computado para evitar rebuild quando chamado em lote.
   */
  async categorizeTransaction(
    rawDescription: string,
    rawAmount: number,
    existingCategories: ExistingCategory[],
    categoryPromptBlock?: string
  ): Promise<CategorizationResult> {
    const cleanedDescription = this.sanitizeData(rawDescription);
    const hash = transactionCacheService.generateHash(cleanedDescription);
    const categoryMaps = this.buildCategoryMaps(existingCategories);

    // Melhoria 5: Lookups de cache em paralelo (economiza uma viagem serial ao banco)
    const [exactHit, similarHit] = await Promise.all([
      transactionCacheService.getExact(hash),
      transactionCacheService.getSimilar(cleanedDescription)
    ]);

    if (exactHit) {
      this.logger?.info({ description: cleanedDescription, category: exactHit.category }, 'TransactionCache: exact match');
      const result: CategorizationResult = {
        categoryName: exactHit.category,
        subCategoryName: exactHit.subCategory || 'Geral',
        confidence: Number(exactHit.confidence),
        source: 'exact_match',
      };
      return this.ensureValidCategoryPair(result, categoryMaps);
    }

    if (similarHit) {
      this.logger?.info({ description: cleanedDescription, category: similarHit.category }, 'TransactionCache: similar match');
      const result: CategorizationResult = {
        categoryName: similarHit.category,
        subCategoryName: similarHit.subCategory || 'Geral',
        confidence: Math.min(Number(similarHit.confidence) * 0.9, 0.99),
        source: 'similar_match',
      };
      return this.ensureValidCategoryPair(result, categoryMaps);
    }

    // Melhoria 4: Reutiliza block pré-computado ou constrói sob demanda
    const promptBlock = categoryPromptBlock ?? this.buildDirectCategorizationBlock(existingCategories);

    // 3. Categorização direta via IA
    let result = await this.tryDirectCategorization(cleanedDescription, rawAmount, promptBlock);

    // 4. Fallback CNAE para resultados de baixa confiança
    if (result.confidence < 0.7 || result.categoryName === "Outros") {
      this.logger?.info({ description: cleanedDescription, initialConfidence: result.confidence }, "Low confidence in direct categorization. Starting CNAE fallback flow.");

      try {
        const cachedIntel = await prisma.companyIntelligence.findUnique({
          where: { rawDescription: cleanedDescription }
        });

        if (cachedIntel) {
          this.logger?.info({ description: cleanedDescription }, "CNAE intelligence found in global cache!");

          const intelResult: CategorizationResult = {
            categoryName: cachedIntel.category,
            subCategoryName: cachedIntel.subCategory || "Geral",
            confidence: Number(cachedIntel.confidence),
            source: 'ai_generated',
          };

          transactionCacheService.save(hash, cleanedDescription, intelResult.categoryName, intelResult.subCategoryName, intelResult.confidence)
            .catch(err => this.logger?.warn({ err }, 'Failed to save CompanyIntelligence hit to TransactionCache'));

          return this.ensureValidCategoryPair(intelResult, categoryMaps);
        }

        const companyInfo = await this.getCompanyCnaeInfo(cleanedDescription);

        if (companyInfo && companyInfo.cnae) {
          this.logger?.info({ company: companyInfo.nome, cnae: companyInfo.cnae }, "CNAE info retrieved, mapping to system categories.");

          const cnaeResult = await this.mapCnaeToCategory(companyInfo, existingCategories);

          if (cnaeResult.confidence > result.confidence) {
            this.logger?.info({
              oldCategory: result.categoryName,
              newCategory: cnaeResult.categoryName,
              confidence: cnaeResult.confidence
            }, "CNAE fallback provided better classification. Saving to global cache.");

            result = cnaeResult;

            await prisma.companyIntelligence.upsert({
              where: { rawDescription: cleanedDescription },
              update: {
                companyName: companyInfo.nome,
                cnpj: companyInfo.cnpj,
                cnae: companyInfo.cnae,
                category: result.categoryName,
                subCategory: result.subCategoryName,
                confidence: result.confidence
              },
              create: {
                rawDescription: cleanedDescription,
                companyName: companyInfo.nome,
                cnpj: companyInfo.cnpj,
                cnae: companyInfo.cnae,
                category: result.categoryName,
                subCategory: result.subCategoryName,
                confidence: result.confidence
              }
            });
          }
        }
      } catch (fallbackError) {
        this.logger?.error({ fallbackError }, "Error during CNAE fallback flow");
      }
    }

    result = this.ensureValidCategoryPair(result, categoryMaps);

    // 5. Persiste resultado no TransactionCache
    result.source = 'ai_generated';
    transactionCacheService.save(hash, cleanedDescription, result.categoryName, result.subCategoryName, result.confidence)
      .catch(err => this.logger?.warn({ err }, 'Failed to save to TransactionCache'));

    return result;
  }

  /**
   * Categoriza uma transação diretamente via IA usando o block de categorias pré-computado.
   */
  private async tryDirectCategorization(
    description: string,
    amount: number,
    categoryBlock: string
  ): Promise<CategorizationResult> {
    const prompt = `
      Você é um Especialista em Classificação Transacional Financeira, focado em alta precisão e padronização de dados bancários.
      Sua tarefa é identificar a Categoria (Pai) e a Subcategoria (Filha) mais adequadas para a transação abaixo.

      Estabelecimento/Descrição: "${description}"
      Valor: R$ ${(amount / 100).toFixed(2)}

      ${categoryBlock}

      DIRETRIZES DE OPERAÇÃO:
      1. Escolha a Categoria Pai e a Subcategoria mais apropriadas da lista fornecida.
      2. RESTRIÇÃO DE SEGURANÇA: NÃO invente categorias fora da lista fornecida.
      3. Se a transação for ambígua ou o estabelecimento for desconhecido e não houver correspondência clara, utilize a categoria "Outros" e subcategoria "Outros/Não Classificado".
      4. Evite alucinações sobre o estabelecimento; atenha-se aos dados fornecidos na descrição.
      5. Você DEVE retornar EXATAMENTE um objeto JSON válido no formato:
      {
        "categoryId": "UUID exato da categoria escolhida",
        "categoryName": "string",
        "subCategoryId": "UUID exato da subcategoria escolhida",
        "subCategoryName": "string",
        "confidence": number (de 0 a 1)
      }
      Não adicione texto explicativo, apenas o JSON.
    `;

    try {
      const { text: responseText } = await aiAdapter.generate(prompt, { format: 'json' });
      return this.parseAIResponse(responseText.trim());
    } catch (error) {
      return { categoryName: "Outros", subCategoryName: "Outros/Não Classificado", confidence: 0 };
    }
  }

  /**
   * Localiza CNPJ e CNAE da empresa para enriquecer a categorização.
   */
  private async getCompanyCnaeInfo(description: string): Promise<{ nome: string, cnpj: string, cnae: string } | null> {
    const prompt = `
# Persona
Você é um Especialista em Pesquisa Cadastral e Consultoria Tributária, com foco em coleta de dados empresariais brasileiros (Receita Federal).

# Objetivo
Localizar o CNPJ e o CNAE Principal de uma empresa específica com base no nome fornecido, garantindo que os dados sejam verídicos e atualizados.

# Instruções de Operação
1. Use apenas conhecimento do modelo sobre empresas amplamente conhecidas; não afirme ter feito consulta em tempo real.
2. Se não houver certeza alta sobre CNPJ ou CNAE, retorne null.
3. Restrição de veracidade: é proibido inventar números de CNPJ ou códigos CNAE.

# Formato de Saída (JSON)
O resultado deve ser retornado exclusivamente no formato JSON abaixo:
{
  "nome": "[Inserir Nome da Fantasia da Empresa]",
  "cnpj": "[Inserir apenas números]",
  "cnae": "[Código] - [Descrição da Atividade]"
}

# Entrada do Usuário
Empresa: ${description}
    `;

    try {
      const { text: responseText } = await aiAdapter.generate(prompt, { format: 'json' });
      if (responseText.trim() === 'null') return null;
      const jsonStart = responseText.indexOf('{');
      const jsonEnd = responseText.lastIndexOf('}');
      if (jsonStart === -1) return null;

      const parsed = companyInfoSchema.safeParse(JSON.parse(responseText.substring(jsonStart, jsonEnd + 1)));
      return parsed.success ? parsed.data : null;
    } catch (error) {
      this.logger?.warn({ error, description }, "Failed to get company CNAE info");
      return null;
    }
  }

  /**
   * Mapeia as informações do CNAE para as categorias do sistema.
   */
  private async mapCnaeToCategory(companyInfo: any, existingCategories: ExistingCategory[]): Promise<CategorizationResult> {
    const mainCategories = existingCategories.filter(c => !c.parent_id);
    const subCategories = existingCategories.filter(c => c.parent_id);

    const prompt = `
      Você é um Especialista em Classificação Financeira e Análise de Dados Econômicos.
      Sua tarefa é usar a Atividade Econômica (CNAE) de uma empresa para determinar a melhor categoria e subcategoria em nosso sistema financeiro.

      DADOS DA EMPRESA:
      Nome: ${companyInfo.nome}
      CNPJ: ${companyInfo.cnpj}
      CNAE (Atividade): ${companyInfo.cnae}

      CATEGORIAS DISPONÍVEIS NO SISTEMA:
      Principais: ${mainCategories.map(c => c.name).join(', ')}
      Subcategorias por Categoria:
      ${mainCategories.map(m => {
      const subs = subCategories.filter(s => s.parent_id === m.id).map(s => s.name);
      return `- ${m.name}: ${subs.join(', ')}`;
    }).join('\n')}

      INSTRUÇÕES:
      1. Analise profundamente a atividade econômica descrita no CNAE.
      2. Mapeie essa atividade para a Categoria e Subcategoria mais lógica dentre as disponíveis.
      3. Seja conservador: se não houver um mapeamento óbvio, prefira "Outros".
      4. Retorne EXATAMENTE um objeto JSON:
      {
        "categoryId": "UUID exato da categoria escolhida",
        "categoryName": "string",
        "subCategoryId": "UUID exato da subcategoria escolhida",
        "subCategoryName": "string",
        "confidence": number (de 0 a 1)
      }
    `;

    try {
      const { text: responseText } = await aiAdapter.generate(prompt, { format: 'json' });
      const result = this.parseAIResponse(responseText.trim());

      const cat = existingCategories.find(c => c.name === result.categoryName && !c.parent_id);
      if (cat) {
        result.categoryId = cat.id;
        const subCat = existingCategories.find(c => c.name === result.subCategoryName && c.parent_id === cat.id);
        if (subCat) result.subCategoryId = subCat.id;
      }

      return result;
    } catch (error) {
      return { categoryName: "Outros", subCategoryName: "Outros/Não Classificado", confidence: 0 };
    }
  }

  /**
   * Extrai e valida JSON da resposta da IA.
   */
  private parseAIResponse(responseText: string): CategorizationResult {
    const jsonStart = responseText.indexOf('{');
    const jsonEnd = responseText.lastIndexOf('}');

    if (jsonStart === -1 || jsonEnd === -1) {
      throw new Error("Resposta inesperada (não JSON) da IA.");
    }

    const jsonStr = responseText.substring(jsonStart, jsonEnd + 1);
    const parsed = aiCategorizationSchema.parse(JSON.parse(jsonStr));
    return {
      categoryId: parsed.categoryId ?? undefined,
      categoryName: parsed.categoryName,
      subCategoryId: parsed.subCategoryId ?? undefined,
      subCategoryName: parsed.subCategoryName ?? undefined,
      confidence: parsed.confidence,
    };
  }

  /**
   * Remove padrões sensíveis comuns (CPFs, e-mails, telefones, números longos).
   */
  private sanitizeData(text: string): string {
    return text
      .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[CPF]")
      .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, "[CNPJ]")
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[EMAIL]")
      .replace(/\b\d{10,}\b/g, "[NUM_CONTA]")
      .replace(/\s*\d{2}\/\d{2}\s*$/, "")
      .trim();
  }
}
