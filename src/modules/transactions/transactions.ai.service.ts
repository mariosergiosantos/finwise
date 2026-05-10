import { aiAdapter } from "../../lib/ai-adapter";
import { prisma } from "../../lib/prisma";
import { Logged } from "../../lib/logger.decorator";
import type { ContextualLogger } from "../../lib/logger";
import { transactionCacheService, type CacheSource } from "../../lib/transaction-cache.service";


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

export interface CategorizedResult extends CategorizationResult {
  description: string;
  amount: number;
  date?: string;
  type?: 'expense' | 'income';
}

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
      3. Extraia a data da transação se disponível (formato YYYY-MM-DD). Se não houver ano no texto, assuma 2026.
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
      return JSON.parse(jsonStr) as ExtractedTransaction[];
    } catch (error) {
      this.logger?.error({ error }, "Error extracting transactions via AI");
      return []; // Retorna vazio em caso de erro crítico para não quebrar o fluxo
    }
  }

  /**
   * Busca no histórico de transações do usuário se já existe uma classificação para este estabelecimento.
   * Prioriza dados históricos para manter a consistência.
   */
  async findHistoricalMatch(userId: string, description: string): Promise<CategorizationResult | null> {
    // Normalização para busca: remove caracteres especiais e converte para uppercase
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
      select: { category: true, subCategory: true },
      orderBy: { createdAt: 'desc' }
    });

    if (!data) {
      return null;
    }

    if (data.category) {
      this.logger?.debug({ category: data.category }, `Historical match found`);
      return {
        categoryName: data.category,
        subCategoryName: data.subCategory || undefined,
        confidence: 1.0
      };
    }

    return null;
  }

  /**
   * Categoriza um lote de transações usando um esquema híbrido:
   * 1. Cache em memória para o mesmo lote (mesma descrição).
   * 2. Histórico no banco de dados (última classificação daquela descrição).
   * 3. IA como fallback final.
   */
  async categorizeTransactionsBatch(
    transactions: ExtractedTransaction[],
    userId: string,
    _client: any, // Retrocompatibilidade removida no uso, mantida assinatura
    categories: ExistingCategory[]
  ): Promise<CategorizedResult[]> {
    const startTime = performance.now();
    const results: CategorizedResult[] = [];
    const batchCache = new Map<string, { categoryName: string, subCategoryName: string, categoryId?: string, subCategoryId?: string }>();

    // Otimização: Buscar histórico para todas as descrições únicas de uma vez só
    const uniqueDescriptions = Array.from(new Set(transactions.map(t => t.description)));

    this.logger?.info(
      {
        totalTransactions: transactions.length,
        uniqueDescriptions: uniqueDescriptions.length,
        descriptions: uniqueDescriptions.slice(0, 3) // primeiras 3 para logging
      },
      'Starting batch categorization'
    );

    const historicalData = await prisma.transaction.findMany({
      where: {
        userId,
        description: { in: uniqueDescriptions }
      },
      select: { description: true, category: true, subCategory: true },
      orderBy: { transactionDate: 'desc' }
    });

    // Mapear o histórico mais recente para cada descrição
    const historyMap = new Map<string, { categoryName: string, subCategoryName: string }>();
    for (const item of historicalData) {
      if (!historyMap.has(item.description)) {
        historyMap.set(item.description, {
          categoryName: item.category,
          subCategoryName: item.subCategory || 'Geral'
        });
      }
    }

    this.logger?.info(
      {
        historicalHits: historyMap.size,
        totalUniqueDescriptions: uniqueDescriptions.length,
        missingFromHistory: uniqueDescriptions.length - historyMap.size
      },
      'Historical data lookup completed'
    );

    // Processamento em lotes para a IA (se necessário) para evitar sobrecarga
    const CONCURRENCY = 3;
    let aiCallsCount = 0;
    let cacheHitsCount = 0;
    let historyHitsCount = 0;

    for (let i = 0; i < transactions.length; i += CONCURRENCY) {
      const batch = transactions.slice(i, i + CONCURRENCY);
      this.logger?.info({ batchIndex: Math.floor(i / CONCURRENCY), batchSize: batch.length }, 'Processing batch sequentially');

      // ⚠️ IMPORTANTE: Processar SEQUENCIALMENTE dentro do lote para que o cache funcione
      // Se usássemos Promise.all(), as transações duplicadas no mesmo lote não seriam detectadas
      const batchResults = [];
      for (const trans of batch) {
        let categoryName = 'Outros';
        let subCategoryName = 'Geral';
        let categoryId: string | undefined = undefined;
        let subCategoryId: string | undefined = undefined;
        let confidence = 1.0;
        let source = 'ai';

        // 1. Verificar Cache de Lote (mesmo estabelecimento no mesmo upload)
        if (batchCache.has(trans.description)) {
          const cached = batchCache.get(trans.description)!;
          categoryName = cached.categoryName;
          subCategoryName = cached.subCategoryName;
          categoryId = cached.categoryId;
          subCategoryId = cached.subCategoryId;
          source = 'batch-cache';
          cacheHitsCount++;

          this.logger?.info(
            { description: trans.description, categoryName, source },
            'Transaction categorized from BATCH CACHE (duplicate in same upload)'
          );
        }
        // 2. Usar Histórico pré-carregado do banco
        else if (historyMap.has(trans.description)) {
          const historical = historyMap.get(trans.description)!;
          categoryName = historical.categoryName;
          subCategoryName = historical.subCategoryName;
          source = 'history';
          historyHitsCount++;

          // Tentar encontrar os IDs das categorias correspondentes nos nomes do histórico
          const cat = categories.find(c => c.name === categoryName && !c.parent_id);
          if (cat) {
            categoryId = cat.id;
            const subCat = categories.find(c => c.name === subCategoryName && c.parent_id === cat.id);
            if (subCat) subCategoryId = subCat.id;
          }

          batchCache.set(trans.description, { categoryName, subCategoryName, categoryId, subCategoryId });

          this.logger?.info(
            { description: trans.description, categoryName, source },
            'Transaction categorized from HISTORICAL DATA'
          );
        }
        // 3. Caso não tenha no histórico, usar IA
        else {
          this.logger?.info(
            { description: trans.description },
            'Calling AI for categorization (no cache/history found)'
          );

          const aiResult = await this.categorizeTransaction(
            trans.description,
            trans.amount,
            categories,
          );
          categoryName = aiResult.categoryName;
          subCategoryName = aiResult.subCategoryName || 'Geral';
          categoryId = aiResult.categoryId || undefined;
          subCategoryId = aiResult.subCategoryId || undefined;
          confidence = aiResult.confidence;
          aiCallsCount++;

          // Alimentar o cache de lote
          batchCache.set(trans.description, { categoryName, subCategoryName, categoryId, subCategoryId });

          this.logger?.info(
            { description: trans.description, categoryName, confidence, source: 'ai-provider' },
            'Transaction categorized via AI'
          );
        }

        const transactionType: 'income' | 'expense' = (trans as any).type || (trans.amount >= 0 ? 'income' : 'expense');

        batchResults.push({
          ...trans,
          categoryName,
          subCategoryName,
          categoryId,
          subCategoryId,
          confidence,
          type: transactionType,
        });
      }

      results.push(...batchResults);
    }

    this.logger?.info(
      {
        totalTransactions: transactions.length,
        aiCallsMade: aiCallsCount,
        cacheHitCount: cacheHitsCount,
        historyHitCount: historyHitsCount,
        totalOptimized: cacheHitsCount + historyHitsCount,
        optimizationPercentage: transactions.length > 0 ? Math.round(((cacheHitsCount + historyHitsCount) / transactions.length) * 100) : 0,
        totalDurationMs: Math.round(performance.now() - startTime)
      },
      '✅ OPTIMIZATION SUMMARY: Batch categorization completed'
    );

    return results;
  }

  /**
   * Recebe os dados brutos de um extrato via PDF ou CSV extraídos previamente,
   * higieniza e envia para a IA classificar em Categoria e Subcategoria.
   * Implementa fluxo de fallback via CNAE se a confiança for baixa.
   */
  async categorizeTransaction(rawDescription: string, rawAmount: number, existingCategories: ExistingCategory[]): Promise<CategorizationResult> {
    const cleanedDescription = this.sanitizeData(rawDescription);
    const hash = transactionCacheService.generateHash(cleanedDescription);

    // 1. EXACT CACHE MATCH
    const exactHit = await transactionCacheService.getExact(hash);
    if (exactHit) {
      this.logger?.info({ description: cleanedDescription, category: exactHit.category }, 'TransactionCache: exact match');
      const result: CategorizationResult = {
        categoryName: exactHit.category,
        subCategoryName: exactHit.subCategory || 'Geral',
        confidence: Number(exactHit.confidence),
        source: 'exact_match',
      };
      const cat = existingCategories.find(c => c.name === result.categoryName && !c.parent_id);
      if (cat) {
        result.categoryId = cat.id;
        const subCat = existingCategories.find(c => c.name === result.subCategoryName && c.parent_id === cat.id);
        if (subCat) result.subCategoryId = subCat.id;
      }
      return result;
    }

    // 2. SIMILAR CACHE MATCH (first-word fuzzy)
    const similarHit = await transactionCacheService.getSimilar(cleanedDescription);
    if (similarHit) {
      this.logger?.info({ description: cleanedDescription, category: similarHit.category }, 'TransactionCache: similar match');
      const result: CategorizationResult = {
        categoryName: similarHit.category,
        subCategoryName: similarHit.subCategory || 'Geral',
        confidence: Math.min(Number(similarHit.confidence) * 0.9, 0.99),
        source: 'similar_match',
      };
      const cat = existingCategories.find(c => c.name === result.categoryName && !c.parent_id);
      if (cat) {
        result.categoryId = cat.id;
        const subCat = existingCategories.find(c => c.name === result.subCategoryName && c.parent_id === cat.id);
        if (subCat) result.subCategoryId = subCat.id;
      }
      return result;
    }

    // 3. TENTATIVA DIRETA DE CATEGORIZAÇÃO VIA IA
    let result = await this.tryDirectCategorization(cleanedDescription, rawAmount, existingCategories);

    // 4. SE A CONFIANÇA FOR BAIXA OU CATEGORIA FOR "OUTROS", USA O FALLBACK VIA CNAE
    if (result.confidence < 0.7 || result.categoryName === "Outros") {
      this.logger?.info({ description: cleanedDescription, initialConfidence: result.confidence }, "Low confidence in direct categorization. Starting CNAE fallback flow.");

      try {
        // 4.1 VERIFICAR CACHE GLOBAL DE INTELIGÊNCIA (CNAE)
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

          const cat = existingCategories.find(c => c.name === intelResult.categoryName && !c.parent_id);
          if (cat) {
            intelResult.categoryId = cat.id;
            const subCat = existingCategories.find(c => c.name === intelResult.subCategoryName && c.parent_id === cat.id);
            if (subCat) intelResult.subCategoryId = subCat.id;
          }

          transactionCacheService.save(hash, cleanedDescription, intelResult.categoryName, intelResult.subCategoryName, intelResult.confidence)
            .catch(err => this.logger?.warn({ err }, 'Failed to save CompanyIntelligence hit to TransactionCache'));

          return intelResult;
        }

        // 4.2 SE NÃO HOUVER NO CACHE, SEGUE COM O FLUXO DE IA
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

    // 5. PERSISTIR RESULTADO NO TRANSACTION CACHE
    result.source = 'ai_generated';
    transactionCacheService.save(hash, cleanedDescription, result.categoryName, result.subCategoryName, result.confidence)
      .catch(err => this.logger?.warn({ err }, 'Failed to save to TransactionCache'));

    return result;
  }

  /**
   * Tenta categorizar diretamente a descrição.
   */
  private async tryDirectCategorization(description: string, amount: number, categories: ExistingCategory[]): Promise<CategorizationResult> {
    const mainCategories = categories.filter(c => !c.parent_id);
    const subCategories = categories.filter(c => c.parent_id);

    const prompt = `
      Você é um Especialista em Classificação Transacional Financeira, focado em alta precisão e padronização de dados bancários.
      Sua tarefa é identificar a Categoria (Pai) e a Subcategoria (Filha) mais adequadas para a transação abaixo.

      Estabelecimento/Descrição: "${description}"
      Valor: R$ ${(amount / 100).toFixed(2)}

      Categorias Pai disponíveis (USE APENAS ESTAS):
      ${mainCategories.map(c => `- ${c.name} (ID: ${c.id})`).join('\n')}

      Subcategorias disponíveis (USE APENAS ESTAS):
      ${subCategories.map(s => {
      const parent = mainCategories.find(m => m.id === s.parent_id);
      return `- ${s.name} (ID: ${s.id}, Categoria Pai: ${parent?.name || 'Desconhecida'})`;
    }).join('\n')}

      DIRETRIZES DE OPERAÇÃO:
      1. Escolha a Categoria Pai e a Subcategoria mais apropriadas da lista fornecida.
      2. RESTRIÇÃO DE SEGURANÇA: NÃO invente categorias fora da lista fornecida.
      3. Se a transação for ambígua ou o estabelecimento for desconhecido e não houver correspondência clara, utilize a categoria "Outros" e subcategoria "Outros/Não Classificado".
      4. Evite alucinações sobre o estabelecimento; atenha-se aos dados fornecidos na descrição.
      5. Você DEVE retornar EXATAMENTE um objeto JSON válido no formato:
      {
        "categoryId": "string ou null",
        "categoryName": "string",
        "subCategoryId": "string ou null",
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
   * Localiza CNPJ e CNAE da empresa (Prompt sugerido pelo usuário).
   */
  private async getCompanyCnaeInfo(description: string): Promise<{ nome: string, cnpj: string, cnae: string } | null> {
    const prompt = `
# Persona
Você é um Especialista em Pesquisa Cadastral e Consultoria Tributária, com foco em coleta de dados empresariais brasileiros (Receita Federal).

# Objetivo
Localizar o CNPJ e o CNAE Principal de uma empresa específica com base no nome fornecido, garantindo que os dados sejam verídicos e atualizados.

# Instruções de Operação
1. Pesquisa em Tempo Real: Utilize seu conhecimento e ferramentas de busca para consultar fontes oficiais ou bases de dados espelhadas da Receita Federal (ex: Redesim, Portais de Transparência, Consultas de CNPJ).
2. Validação: Cruze o nome da empresa com a Razão Social ou Nome Fantasia para garantir que o CNPJ pertence à entidade correta.
3. Extração do CNAE: Identifique o Código e a Descrição da Atividade Econômica Principal (CNAE).
4. Restrição de Veracidade: É estritamente proibido inventar números de CNPJ ou códigos CNAE. Se os dados não forem localizados com 100% de certeza, informe que a empresa não foi encontrada.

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
      const jsonStart = responseText.indexOf('{');
      const jsonEnd = responseText.lastIndexOf('}');
      if (jsonStart === -1) return null;

      return JSON.parse(responseText.substring(jsonStart, jsonEnd + 1));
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
        "categoryId": "string ou null",
        "categoryName": "string",
        "subCategoryId": "string ou null",
        "subCategoryName": "string",
        "confidence": number (de 0 a 1)
      }
    `;

    try {
      const { text: responseText } = await aiAdapter.generate(prompt, { format: 'json' });
      const result = this.parseAIResponse(responseText.trim());

      // Validação: garantir que a categoria existe de fato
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
   * Helper para extrair JSON da resposta da IA (limpeza de blocos de código)
   */
  private parseAIResponse(responseText: string): CategorizationResult {
    const jsonStart = responseText.indexOf('{');
    const jsonEnd = responseText.lastIndexOf('}');

    if (jsonStart === -1 || jsonEnd === -1) {
      throw new Error("Resposta inesperada (não JSON) da IA.");
    }

    const jsonStr = responseText.substring(jsonStart, jsonEnd + 1);
    return JSON.parse(jsonStr) as CategorizationResult;
  }

  /**
   * Remove padrões sensíveis comuns (CPFs, e-mails, telefones, números longos)
   */
  private sanitizeData(text: string): string {
    return text
      .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[CPF]")
      .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, "[CNPJ]")
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[EMAIL]")
      .replace(/\b\d{10,}\b/g, "[NUM_CONTA]")
      .trim();
  }
}
