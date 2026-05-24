import { z } from 'zod';
import { aiAdapter } from '../../lib/ai-adapter';
import { Logged } from '../../lib/logger.decorator';
import type { ContextualLogger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
import { transactionCacheService, type CacheSource } from '../../lib/transaction-cache.service';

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

  async extractTransactionsFromText(text: string): Promise<ExtractedTransaction[]> {
    const prompt = `
      Voce e um assistente financeiro especialista em extracao de dados.
      Sua tarefa e extrair todas as transacoes financeiras do texto abaixo, que pode ser de um extrato bancario ou fatura.

      Texto do Extrato:
      "${text}"

      Instrucoes GERAIS:
      1. Extraia a descricao clara da transacao.
      2. Extraia o valor numerico. IMPORTANTE: Valores que representam GASTOS/SAIDAS devem ser NEGATIVOS. Valores que representam GANHOS/ENTRADAS devem ser POSITIVOS.
      3. Extraia a data da transacao se disponivel (formato YYYY-MM-DD). Se nao houver ano no texto, assuma ${new Date().getFullYear()}.
      4. Voce DEVE retornar EXATAMENTE um array JSON de objetos no formato:
      [
        {
          "description": "string",
          "amount": number,
          "date": "string ou null"
        }
      ]
      Nao adicione texto explicativo, apenas o array JSON.
    `;

    try {
      const { text: responseText, provider, durationMs } = await aiAdapter.generate(prompt, { format: 'json' });
      this.logger?.info({ provider, durationMs }, `Transactions extracted via provider: ${provider}`);

      const jsonStart = responseText.indexOf('[');
      const jsonEnd = responseText.lastIndexOf(']');

      if (jsonStart === -1 || jsonEnd === -1) {
        throw new Error('Resposta da IA para extracao nao contem um array JSON valido.');
      }

      const jsonStr = responseText.substring(jsonStart, jsonEnd + 1);
      const parsed = extractedTransactionsSchema.safeParse(JSON.parse(jsonStr));
      if (!parsed.success) {
        this.logger?.warn({ issues: parsed.error.issues }, 'Invalid AI extraction payload');
        return [];
      }

      return parsed.data.map((transaction) => ({
        description: transaction.description,
        amount: transaction.amount,
        date: transaction.date ?? undefined,
      }));
    } catch (error) {
      this.logger?.error({ error }, 'Error extracting transactions via AI');
      return [];
    }
  }

  async findHistoricalMatch(userId: string, description: string): Promise<CategorizationResult | null> {
    const normalizedDescription = description
      .replace(/[^a-zA-Z0-9\\s]/g, '')
      .trim()
      .toUpperCase();

    if (!normalizedDescription) return null;

    const data = await prisma.transaction.findFirst({
      where: {
        userId,
        description: {
          contains: normalizedDescription,
          mode: 'insensitive',
        },
      },
      select: {
        category: { select: { name: true } },
        subCategory: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!data) {
      return null;
    }

    if (data.category) {
      this.logger?.debug({ category: data.category.name }, 'Historical match found');
      return {
        categoryName: data.category.name,
        subCategoryName: data.subCategory?.name ?? undefined,
        confidence: 1.0,
      };
    }

    return null;
  }

  private normalizeCategoryName(value?: string | null) {
    return value
      ?.trim()
      .normalize('NFD')
      .replace(/[\\u0300-\\u036f]/g, '')
      .toLowerCase() ?? '';
  }

  private buildCategoryMaps(categories: ExistingCategory[]): CategoryMaps {
    const byId = new Map(categories.map((category) => [category.id, category]));
    const mainCatByName = new Map(
      categories.filter((category) => !category.parent_id).map((category) => [this.normalizeCategoryName(category.name), category]),
    );
    const subCatByKey = new Map(
      categories.filter((category) => category.parent_id).map((category) => [`${this.normalizeCategoryName(category.name)}::${category.parent_id}`, category]),
    );
    const fallbackCategory = mainCatByName.get(this.normalizeCategoryName('Outros'));
    const fallbackSubCategory = fallbackCategory
      ? subCatByKey.get(`${this.normalizeCategoryName('Outros/Não Classificado')}::${fallbackCategory.id}`)
        ?? categories.find((category) => category.parent_id === fallbackCategory.id)
      : undefined;

    return { byId, mainCatByName, subCatByKey, fallbackCategory, fallbackSubCategory };
  }

  private resolveCategoryIds(
    categoryName: string,
    subCategoryName: string,
    maps: CategoryMaps,
  ): { categoryId?: string; subCategoryId?: string } {
    const category = maps.mainCatByName.get(this.normalizeCategoryName(categoryName));
    if (!category) return {};
    const subCategory = maps.subCatByKey.get(`${this.normalizeCategoryName(subCategoryName)}::${category.id}`);
    return { categoryId: category.id, subCategoryId: subCategory?.id };
  }

  private ensureValidCategoryPair(
    result: CategorizationResult,
    maps: CategoryMaps,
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

  private buildDirectCategorizationBlock(categories: ExistingCategory[]): string {
    const mainCategories = categories.filter((category) => !category.parent_id);
    const subCategories = categories.filter((category) => category.parent_id);

    return `Categorias Pai disponiveis (USE APENAS ESTAS):
${mainCategories.map((category) => `- ${category.name} (ID: ${category.id})`).join('\\n')}

Subcategorias disponiveis (USE APENAS ESTAS):
${subCategories.map((subcategory) => {
      const parent = mainCategories.find((category) => category.id === subcategory.parent_id);
      return `- ${subcategory.name} (ID: ${subcategory.id}, Categoria Pai: ${parent?.name || 'Desconhecida'})`;
    }).join('\\n')}`;
  }

  private async categorizeWithBatchPrompt(
    transactions: ExtractedTransaction[],
    categoryBlock: string,
    categoryMaps: CategoryMaps,
  ): Promise<Map<string, CategorizationResult>> {
    if (transactions.length === 0) return new Map();

    const prompt = `
      Voce e um Especialista em Classificacao Transacional Financeira, focado em alta precisao e padronizacao de dados bancarios.
      Sua tarefa e categorizar MULTIPLAS transacoes financeiras em uma unica resposta.

      ${categoryBlock}

      DIRETRIZES DE OPERACAO:
      1. Categorize cada transacao usando APENAS as categorias fornecidas acima.
      2. RESTRICAO DE SEGURANCA: NAO invente categorias fora da lista fornecida.
      3. Se a transacao for ambigua ou o estabelecimento for desconhecido, utilize "Outros" e "Outros/Não Classificado".
      4. Voce DEVE retornar EXATAMENTE um array JSON com um objeto por transacao na ordem dos indices:
      [
        {
          "index": number,
          "categoryId": "UUID exato da categoria escolhida",
          "categoryName": "string",
          "subCategoryId": "UUID exato da subcategoria escolhida",
          "subCategoryName": "string",
          "confidence": number
        }
      ]
      Nao adicione texto explicativo, apenas o array JSON.

      Transacoes para categorizar:
      ${JSON.stringify(transactions.map((transaction, index) => ({
      index,
      description: transaction.description,
      amount: (transaction.amount / 100).toFixed(2),
    })), null, 2)}
    `;

    try {
      const { text: responseText, provider, durationMs } = await aiAdapter.generate(prompt, { format: 'json' });
      this.logger?.info({ provider, durationMs, count: transactions.length }, 'Batch AI prompt completed');

      const jsonStart = responseText.indexOf('[');
      const jsonEnd = responseText.lastIndexOf(']');
      if (jsonStart === -1 || jsonEnd === -1) throw new Error('No JSON array in batch AI response');

      const parsed = batchCategorizationSchema.safeParse(
        JSON.parse(responseText.substring(jsonStart, jsonEnd + 1)),
      );
      if (!parsed.success) {
        this.logger?.warn({ issues: parsed.error.issues }, 'Invalid batch AI payload');
        return new Map();
      }

      const resultMap = new Map<string, CategorizationResult>();
      for (const item of parsed.data) {
        const transaction = transactions[item.index];
        if (transaction) {
          const rawResult = {
            categoryId: item.categoryId ?? undefined,
            categoryName: item.categoryName || 'Outros',
            subCategoryId: item.subCategoryId ?? undefined,
            subCategoryName: item.subCategoryName || 'Outros/Não Classificado',
            confidence: item.confidence ?? 0,
            source: 'ai_generated' as const,
          };
          resultMap.set(transaction.description, this.ensureValidCategoryPair(rawResult, categoryMaps));
        }
      }
      return resultMap;
    } catch (error) {
      this.logger?.warn({ error, count: transactions.length }, 'Batch AI prompt failed, falling back to individual calls');
      return new Map();
    }
  }

  async categorizeTransactionsBatch(
    transactions: ExtractedTransaction[],
    userId: string,
    _unused: unknown,
    categories: ExistingCategory[],
  ): Promise<CategorizedResult[]> {
    const startTime = performance.now();
    const results: CategorizedResult[] = [];
    const batchCache = new Map<string, { categoryName: string; subCategoryName: string; categoryId?: string; subCategoryId?: string }>();

    const categoryMaps = this.buildCategoryMaps(categories);
    const categoryBlock = this.buildDirectCategorizationBlock(categories);

    const uniqueDescriptions = Array.from(new Set(transactions.map((transaction) => transaction.description)));

    this.logger?.info(
      { totalTransactions: transactions.length, uniqueDescriptions: uniqueDescriptions.length, descriptions: uniqueDescriptions.slice(0, 3) },
      'Starting batch categorization',
    );

    const historicalData = await prisma.transaction.findMany({
      where: { userId, description: { in: uniqueDescriptions } },
      select: {
        description: true,
        category: { select: { name: true } },
        subCategory: { select: { name: true } },
      },
      orderBy: { transactionDate: 'desc' },
    });

    const historyMap = new Map<string, { categoryName: string; subCategoryName: string }>();
    for (const item of historicalData) {
      if (!historyMap.has(item.description) && item.category) {
        historyMap.set(item.description, {
          categoryName: item.category.name,
          subCategoryName: item.subCategory?.name ?? 'Geral',
        });
      }
    }

    const descriptionsNeedingAI = uniqueDescriptions.filter((description) => !historyMap.has(description));
    const sanitizedForIntel = descriptionsNeedingAI.map((description) => this.sanitizeData(description));
    const preloadedIntel = await prisma.companyIntelligence.findMany({
      where: { rawDescription: { in: sanitizedForIntel } },
    });
    const intelligenceMap = new Map(preloadedIntel.map((intelligence) => [intelligence.rawDescription, intelligence]));

    this.logger?.info(
      {
        historicalHits: historyMap.size,
        intelligencePreloaded: intelligenceMap.size,
        candidatesForBatchAI: descriptionsNeedingAI.length - intelligenceMap.size,
      },
      'Pre-load phase completed',
    );

    const uniqueTransForBatchAI = descriptionsNeedingAI
      .filter((description) => !intelligenceMap.has(description))
      .map((description) => transactions.find((transaction) => transaction.description === description)!)
      .filter(Boolean);

    const batchAIResults = await this.categorizeWithBatchPrompt(uniqueTransForBatchAI, categoryBlock, categoryMaps);

    let aiCallsCount = 0;
    let cacheHitsCount = 0;
    let historyHitsCount = 0;
    let intelligenceHitsCount = 0;
    let batchAIHitsCount = 0;

    for (const transaction of transactions) {
      let categoryName = 'Outros';
      let subCategoryName = 'Geral';
      let categoryId: string | undefined;
      let subCategoryId: string | undefined;
      let confidence = 1.0;

      if (batchCache.has(transaction.description)) {
        const cached = batchCache.get(transaction.description)!;
        ({ categoryName, subCategoryName, categoryId, subCategoryId } = cached);
        cacheHitsCount++;
        this.logger?.info({ description: transaction.description, categoryName, source: 'batch-cache' }, 'Transaction categorized from BATCH CACHE');
      } else if (historyMap.has(transaction.description)) {
        const historical = historyMap.get(transaction.description)!;
        ({ categoryName, subCategoryName } = historical);
        historyHitsCount++;
        ({ categoryId, subCategoryId, categoryName, subCategoryName } = this.ensureValidCategoryPair(
          { categoryName, subCategoryName, confidence },
          categoryMaps,
        ));
        batchCache.set(transaction.description, { categoryName, subCategoryName, categoryId, subCategoryId });
        this.logger?.info({ description: transaction.description, categoryName, source: 'history' }, 'Transaction categorized from HISTORICAL DATA');
      } else if (intelligenceMap.has(this.sanitizeData(transaction.description))) {
        const intelligence = intelligenceMap.get(this.sanitizeData(transaction.description))!;
        categoryName = intelligence.category;
        subCategoryName = intelligence.subCategory || 'Geral';
        confidence = Number(intelligence.confidence);
        intelligenceHitsCount++;
        ({ categoryId, subCategoryId, categoryName, subCategoryName } = this.ensureValidCategoryPair(
          { categoryName, subCategoryName, confidence },
          categoryMaps,
        ));
        batchCache.set(transaction.description, { categoryName, subCategoryName, categoryId, subCategoryId });

        const cleanDescription = this.sanitizeData(transaction.description);
        const hash = transactionCacheService.generateHash(cleanDescription);
        transactionCacheService.save(hash, cleanDescription, categoryName, subCategoryName, confidence)
          .catch((error) => this.logger?.warn({ err: error }, 'Failed to save intelligence hit to TransactionCache'));

        this.logger?.info({ description: transaction.description, categoryName, confidence }, 'Transaction categorized from pre-loaded COMPANY INTELLIGENCE');
      } else if (batchAIResults.has(transaction.description)) {
        const aiResult = batchAIResults.get(transaction.description)!;
        categoryName = aiResult.categoryName;
        subCategoryName = aiResult.subCategoryName || 'Geral';
        confidence = aiResult.confidence;

        ({ categoryId, subCategoryId, categoryName, subCategoryName } = this.ensureValidCategoryPair(
          { ...aiResult, categoryName, subCategoryName, confidence },
          categoryMaps,
        ));

        batchAIHitsCount++;
        batchCache.set(transaction.description, { categoryName, subCategoryName, categoryId, subCategoryId });

        const cleanDescription = this.sanitizeData(transaction.description);
        const hash = transactionCacheService.generateHash(cleanDescription);
        transactionCacheService.save(hash, cleanDescription, categoryName, subCategoryName, confidence)
          .catch((error) => this.logger?.warn({ err: error }, 'Failed to save batch AI result to TransactionCache'));

        this.logger?.info({ description: transaction.description, categoryName, confidence }, 'Transaction categorized from BATCH AI');
      } else {
        this.logger?.info({ description: transaction.description }, 'Calling individual AI (batch AI fallback)');
        const aiResult = await this.categorizeTransaction(transaction.description, transaction.amount, categories, categoryBlock);
        categoryName = aiResult.categoryName;
        subCategoryName = aiResult.subCategoryName || 'Geral';
        confidence = aiResult.confidence;
        ({ categoryId, subCategoryId, categoryName, subCategoryName } = this.ensureValidCategoryPair(
          { ...aiResult, categoryName, subCategoryName, confidence },
          categoryMaps,
        ));
        aiCallsCount++;
        batchCache.set(transaction.description, { categoryName, subCategoryName, categoryId, subCategoryId });
      }

      const transactionType: 'income' | 'expense' = (transaction as any).type || (transaction.amount >= 0 ? 'income' : 'expense');
      results.push({
        ...transaction,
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
        totalDurationMs: Math.round(performance.now() - startTime),
      },
      'OPTIMIZATION SUMMARY: Batch categorization completed',
    );

    return results;
  }

  async categorizeTransaction(
    rawDescription: string,
    rawAmount: number,
    existingCategories: ExistingCategory[],
    categoryPromptBlock?: string,
  ): Promise<CategorizationResult> {
    const cleanedDescription = this.sanitizeData(rawDescription);
    const hash = transactionCacheService.generateHash(cleanedDescription);
    const categoryMaps = this.buildCategoryMaps(existingCategories);

    const [exactHit, similarHit] = await Promise.all([
      transactionCacheService.getExact(hash),
      transactionCacheService.getSimilar(cleanedDescription),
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

    const promptBlock = categoryPromptBlock ?? this.buildDirectCategorizationBlock(existingCategories);
    let result = await this.tryDirectCategorization(cleanedDescription, rawAmount, promptBlock);

    if (result.confidence < 0.7 || result.categoryName === 'Outros') {
      this.logger?.info({ description: cleanedDescription, initialConfidence: result.confidence }, 'Low confidence in direct categorization. Starting CNAE fallback flow.');

      try {
        const cachedIntel = await prisma.companyIntelligence.findUnique({
          where: { rawDescription: cleanedDescription },
        });

        if (cachedIntel) {
          this.logger?.info({ description: cleanedDescription }, 'CNAE intelligence found in global cache');

          const intelResult: CategorizationResult = {
            categoryName: cachedIntel.category,
            subCategoryName: cachedIntel.subCategory || 'Geral',
            confidence: Number(cachedIntel.confidence),
            source: 'ai_generated',
          };

          transactionCacheService.save(hash, cleanedDescription, intelResult.categoryName, intelResult.subCategoryName, intelResult.confidence)
            .catch((error) => this.logger?.warn({ err: error }, 'Failed to save CompanyIntelligence hit to TransactionCache'));

          return this.ensureValidCategoryPair(intelResult, categoryMaps);
        }

        const companyInfo = await this.getCompanyCnaeInfo(cleanedDescription);

        if (companyInfo && companyInfo.cnae) {
          this.logger?.info({ company: companyInfo.nome, cnae: companyInfo.cnae }, 'CNAE info retrieved, mapping to system categories.');

          const cnaeResult = await this.mapCnaeToCategory(companyInfo, existingCategories);

          if (cnaeResult.confidence > result.confidence) {
            this.logger?.info({
              oldCategory: result.categoryName,
              newCategory: cnaeResult.categoryName,
              confidence: cnaeResult.confidence,
            }, 'CNAE fallback provided better classification. Saving to global cache.');

            result = cnaeResult;

            await prisma.companyIntelligence.upsert({
              where: { rawDescription: cleanedDescription },
              update: {
                companyName: companyInfo.nome,
                cnpj: companyInfo.cnpj,
                cnae: companyInfo.cnae,
                category: result.categoryName,
                subCategory: result.subCategoryName,
                confidence: result.confidence,
              },
              create: {
                rawDescription: cleanedDescription,
                companyName: companyInfo.nome,
                cnpj: companyInfo.cnpj,
                cnae: companyInfo.cnae,
                category: result.categoryName,
                subCategory: result.subCategoryName,
                confidence: result.confidence,
              },
            });
          }
        }
      } catch (fallbackError) {
        this.logger?.error({ fallbackError }, 'Error during CNAE fallback flow');
      }
    }

    result = this.ensureValidCategoryPair(result, categoryMaps);
    result.source = 'ai_generated';
    transactionCacheService.save(hash, cleanedDescription, result.categoryName, result.subCategoryName, result.confidence)
      .catch((error) => this.logger?.warn({ err: error }, 'Failed to save to TransactionCache'));

    return result;
  }

  private async tryDirectCategorization(
    description: string,
    amount: number,
    categoryBlock: string,
  ): Promise<CategorizationResult> {
    const prompt = `
      Voce e um Especialista em Classificacao Transacional Financeira, focado em alta precisao e padronizacao de dados bancarios.
      Sua tarefa e identificar a Categoria (Pai) e a Subcategoria (Filha) mais adequadas para a transacao abaixo.

      Estabelecimento/Descricao: "${description}"
      Valor: R$ ${(amount / 100).toFixed(2)}

      ${categoryBlock}

      DIRETRIZES DE OPERACAO:
      1. Escolha a Categoria Pai e a Subcategoria mais apropriadas da lista fornecida.
      2. RESTRICAO DE SEGURANCA: NAO invente categorias fora da lista fornecida.
      3. Se a transacao for ambigua ou o estabelecimento for desconhecido e nao houver correspondencia clara, utilize a categoria "Outros" e subcategoria "Outros/Não Classificado".
      4. Evite alucinacoes sobre o estabelecimento; atenha-se aos dados fornecidos na descricao.
      5. Voce DEVE retornar EXATAMENTE um objeto JSON valido no formato:
      {
        "categoryId": "UUID exato da categoria escolhida",
        "categoryName": "string",
        "subCategoryId": "UUID exato da subcategoria escolhida",
        "subCategoryName": "string",
        "confidence": number
      }
      Nao adicione texto explicativo, apenas o JSON.
    `;

    try {
      const { text: responseText } = await aiAdapter.generate(prompt, { format: 'json' });
      return this.parseAIResponse(responseText.trim());
    } catch {
      return { categoryName: 'Outros', subCategoryName: 'Outros/Não Classificado', confidence: 0 };
    }
  }

  private async getCompanyCnaeInfo(description: string): Promise<{ nome: string; cnpj: string; cnae: string } | null> {
    const prompt = `
# Persona
Voce e um Especialista em Pesquisa Cadastral e Consultoria Tributaria, com foco em coleta de dados empresariais brasileiros.

# Objetivo
Localizar o CNPJ e o CNAE Principal de uma empresa especifica com base no nome fornecido, garantindo que os dados sejam veridicos e atualizados.

# Instrucoes de Operacao
1. Use apenas conhecimento do modelo sobre empresas amplamente conhecidas; nao afirme ter feito consulta em tempo real.
2. Se nao houver certeza alta sobre CNPJ ou CNAE, retorne null.
3. Restricao de veracidade: e proibido inventar numeros de CNPJ ou codigos CNAE.

# Formato de Saida (JSON)
{
  "nome": "[Inserir Nome da Fantasia da Empresa]",
  "cnpj": "[Inserir apenas numeros]",
  "cnae": "[Codigo] - [Descricao da Atividade]"
}

# Entrada do Usuario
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
      this.logger?.warn({ error, description }, 'Failed to get company CNAE info');
      return null;
    }
  }

  private async mapCnaeToCategory(companyInfo: any, existingCategories: ExistingCategory[]): Promise<CategorizationResult> {
    const mainCategories = existingCategories.filter((category) => !category.parent_id);
    const subCategories = existingCategories.filter((category) => category.parent_id);

    const prompt = `
      Voce e um Especialista em Classificacao Financeira e Analise de Dados Economicos.
      Sua tarefa e usar a Atividade Economica (CNAE) de uma empresa para determinar a melhor categoria e subcategoria em nosso sistema financeiro.

      DADOS DA EMPRESA:
      Nome: ${companyInfo.nome}
      CNPJ: ${companyInfo.cnpj}
      CNAE (Atividade): ${companyInfo.cnae}

      CATEGORIAS DISPONIVEIS NO SISTEMA:
      Principais: ${mainCategories.map((category) => category.name).join(', ')}
      Subcategorias por Categoria:
      ${mainCategories.map((mainCategory) => {
      const subs = subCategories.filter((subcategory) => subcategory.parent_id === mainCategory.id).map((subcategory) => subcategory.name);
      return `- ${mainCategory.name}: ${subs.join(', ')}`;
    }).join('\\n')}

      INSTRUCOES:
      1. Analise profundamente a atividade economica descrita no CNAE.
      2. Mapeie essa atividade para a Categoria e Subcategoria mais logica dentre as disponiveis.
      3. Seja conservador: se nao houver um mapeamento obvio, prefira "Outros".
      4. Retorne EXATAMENTE um objeto JSON:
      {
        "categoryId": "UUID exato da categoria escolhida",
        "categoryName": "string",
        "subCategoryId": "UUID exato da subcategoria escolhida",
        "subCategoryName": "string",
        "confidence": number
      }
    `;

    try {
      const { text: responseText } = await aiAdapter.generate(prompt, { format: 'json' });
      const result = this.parseAIResponse(responseText.trim());

      const category = existingCategories.find((existing) => existing.name === result.categoryName && !existing.parent_id);
      if (category) {
        result.categoryId = category.id;
        const subCategory = existingCategories.find((existing) => existing.name === result.subCategoryName && existing.parent_id === category.id);
        if (subCategory) result.subCategoryId = subCategory.id;
      }

      return result;
    } catch {
      return { categoryName: 'Outros', subCategoryName: 'Outros/Não Classificado', confidence: 0 };
    }
  }

  private parseAIResponse(responseText: string): CategorizationResult {
    const jsonStart = responseText.indexOf('{');
    const jsonEnd = responseText.lastIndexOf('}');

    if (jsonStart === -1 || jsonEnd === -1) {
      throw new Error('Resposta inesperada (nao JSON) da IA.');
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

  private sanitizeData(text: string): string {
    return text
      .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF]')
      .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, '[CNPJ]')
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL]')
      .replace(/\b\d{10,}\b/g, '[NUM_CONTA]')
      .replace(/\s*\d{2}\/\d{2}\s*$/, '')
      .trim();
  }
}
