import { aiAdapter } from "../../lib/ai-adapter";
import { supabase, getUserSupabase } from "../../lib/supabase";
import { Logged } from "../../lib/logger.decorator";
import type { ContextualLogger } from "../../lib/logger";
import type { SupabaseClient } from '@supabase/supabase-js';


export interface CategorizationResult {
  categoryId?: string;
  categoryName: string;
  subCategoryId?: string;
  subCategoryName?: string;
  confidence: number;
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
      const { text: responseText, provider } = await aiAdapter.generate(prompt, { format: 'json' });
      this.logger?.info(`Transactions extracted via provider: ${provider}`);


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
  async findHistoricalMatch(userId: string, description: string, token?: string): Promise<CategorizationResult | null> {
    const client = token ? getUserSupabase(token) : supabase;

    // Normalização para busca: remove caracteres especiais e converte para uppercase
    const normalizedDescription = description
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .trim()
      .toUpperCase();

    if (!normalizedDescription) return null;

    const { data, error } = await client
      .from('transactions')
      .select('category, sub_category')
      .eq('user_id', userId)
      .ilike('description', `%${normalizedDescription}%`)
      .order('created_at', { ascending: false })
      .limit(1);

    if (error || !data || data.length === 0) {
      return null;
    }

    const match = data[0];
    if (match.category) {
      this.logger?.debug({ category: match.category }, `Historical match found`);
      return {
        categoryName: match.category,
        subCategoryName: match.sub_category || undefined,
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
    client: SupabaseClient,
    categories: ExistingCategory[]
  ): Promise<CategorizedResult[]> {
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

    const { data: historicalData } = await client
      .from('transactions')
      .select('description, category, sub_category')
      .eq('user_id', userId)
      .in('description', uniqueDescriptions)
      .order('transaction_date', { ascending: false });

    // Mapear o histórico mais recente para cada descrição
    const historyMap = new Map<string, { categoryName: string, subCategoryName: string }>();
    if (historicalData) {
      for (const item of historicalData) {
        if (!historyMap.has(item.description)) {
          historyMap.set(item.description, {
            categoryName: item.category,
            subCategoryName: item.sub_category || 'Geral'
          });
        }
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

        const transactionType: 'income' | 'expense' = trans.amount >= 0 ? 'income' : 'expense';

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
        optimizationPercentage: transactions.length > 0 ? Math.round(((cacheHitsCount + historyHitsCount) / transactions.length) * 100) : 0
      },
      '✅ OPTIMIZATION SUMMARY: Batch categorization completed'
    );

    return results;
  }

  /**
   * Recebe os dados brutos de um extrato via PDF ou CSV extraídos previamente,
   * higieniza e envia para a IA classificar em Categoria e Subcategoria.
   */
  async categorizeTransaction(rawDescription: string, rawAmount: number, existingCategories: ExistingCategory[]): Promise<CategorizationResult> {
    // 1. Higienização: Remover possíveis CPFs/CNPJs ou nomes completos suspeitos com regex básico
    const cleanedDescription = this.sanitizeData(rawDescription);

    // Separar categorias principais de subcategorias para o prompt
    const mainCategories = existingCategories.filter(c => !c.parent_id);
    const subCategories = existingCategories.filter(c => c.parent_id);

    // 2. Montar prompt para a IA
    const prompt = `
      Você é um Especialista em Classificação Transacional Financeira, focado em alta precisão e padronização de dados bancários.
      Sua tarefa é identificar a Categoria (Pai) e a Subcategoria (Filha) mais adequadas para a transação abaixo.

      Estabelecimento/Descrição: "${cleanedDescription}"
      Valor: R$ ${(rawAmount / 100).toFixed(2)}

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
        "confidence": "um número de 0 a 1"
      }
      Não adicione texto explicativo, apenas o JSON.
    `;

    this.logger?.debug({ description: cleanedDescription, amount: rawAmount }, "Processing transaction categorization");

    try {
      const { text: responseText, provider } = await aiAdapter.generate(prompt, { format: 'json' });
      this.logger?.info({ provider }, `Transaction categorized via AI`);
      return this.parseAIResponse(responseText.trim());
    } catch (error) {
      this.logger?.error({ error }, "Final failure during AI categorization");
      // Retorna uma classificação padrão caso todas as IAs falhem
      return {
        categoryName: "Outros",
        subCategoryName: "Outros/Não Classificado",
        confidence: 0
      };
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
