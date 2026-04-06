import { aiAdapter } from "../../lib/ai-adapter";
import type { SupabaseClient } from '@supabase/supabase-js';


interface CategorizationResult {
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

export class TransactionAIService {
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
      console.log(`[AI Extraction] Gerado via: ${provider}`);

      
      const jsonStart = responseText.indexOf('[');
      const jsonEnd = responseText.lastIndexOf(']');
      
      if (jsonStart === -1 || jsonEnd === -1) {
        throw new Error("Resposta da IA para extração não contém um array JSON válido.");
      }

      const jsonStr = responseText.substring(jsonStart, jsonEnd + 1);
      return JSON.parse(jsonStr) as ExtractedTransaction[];
    } catch (error) {
      console.error("Erro ao extrair transações via IA:", error);
      return []; // Retorna vazio em caso de erro crítico para não quebrar o fluxo
    }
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

    // Processamento em lotes para a IA (se necessário) para evitar sobrecarga
    const CONCURRENCY = 3;

    for (let i = 0; i < transactions.length; i += CONCURRENCY) {
      const batch = transactions.slice(i, i + CONCURRENCY);

      const batchResults = await Promise.all(batch.map(async (trans) => {
        let categoryName = 'Outros';
        let subCategoryName = 'Geral';
        let categoryId: string | undefined = undefined;
        let subCategoryId: string | undefined = undefined;
        let confidence = 1.0;

        // 1. Verificar Cache de Lote (mesmo estabelecimento no mesmo upload)
        if (batchCache.has(trans.description)) {
          const cached = batchCache.get(trans.description)!;
          categoryName = cached.categoryName;
          subCategoryName = cached.subCategoryName;
          categoryId = cached.categoryId;
          subCategoryId = cached.subCategoryId;
        }
        // 2. Usar Histórico pré-carregado do banco
        else if (historyMap.has(trans.description)) {
          const historical = historyMap.get(trans.description)!;
          categoryName = historical.categoryName;
          subCategoryName = historical.subCategoryName;

          // Tentar encontrar os IDs das categorias correspondentes nos nomes do histórico
          const cat = categories.find(c => c.name === categoryName && !c.parent_id);
          if (cat) {
            categoryId = cat.id;
            const subCat = categories.find(c => c.name === subCategoryName && c.parent_id === cat.id);
            if (subCat) subCategoryId = subCat.id;
          }

          batchCache.set(trans.description, { categoryName, subCategoryName, categoryId, subCategoryId });
        }
        // 3. Caso não tenha no histórico, usar IA
        else {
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

          // Alimentar o cache de lote
          batchCache.set(trans.description, { categoryName, subCategoryName, categoryId, subCategoryId });
        }

        return {
          ...trans,
          categoryName,
          subCategoryName,
          categoryId,
          subCategoryId,
          confidence,
          type: trans.amount >= 0 ? 'income' : 'expense' as const
        };
      }));

      results.push(...batchResults);
    }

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
      Você é um assistente financeiro especialista em categorização de transações.
      Sua tarefa é identificar a Categoria (Pai) e a Subcategoria (Filha) mais adequadas para a transação abaixo.

      Estabelecimento/Descrição: "${cleanedDescription}"
      Valor: R$ ${(rawAmount / 100).toFixed(2)}
      
      Categorias Pai disponíveis:
      ${mainCategories.map(c => `- ${c.name} (ID: ${c.id})`).join('\n')}
      
      Subcategorias disponíveis:
      ${subCategories.map(s => {
        const parent = mainCategories.find(m => m.id === s.parent_id);
        return `- ${s.name} (ID: ${s.id}, Categoria Pai: ${parent?.name || 'Desconhecida'})`;
      }).join('\n')}

      Instruções:
      1. Escolha a Categoria Pai e a Subcategoria mais apropriadas.
      2. Priorize categorias existentes se houver uma correspondência clara.
      3. Se não houver uma subcategoria correspondente, sugira uma nova em 'subCategoryName' mas tente manter a 'categoryName' dentro das existentes se possível.
      4. Se sugerir uma nova categoria pai, deixe 'categoryId' vazio. Se sugerir uma nova subcategoria, deixe 'subCategoryId' vazio.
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

    console.log("Processando categorização hierárquica para:", cleanedDescription);

    try {
      const { text: responseText, provider } = await aiAdapter.generate(prompt, { format: 'json' });
      console.log(`[AI Categorization] Gerado via: ${provider}`);
      return this.parseAIResponse(responseText.trim());
    } catch (error) {
      console.error("Falha final ao categorizar via AI:", error);
      // Retorna uma classificação padrão caso todas as IAs falhem
      return {
        categoryName: "Outros",
        subCategoryName: "Geral",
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
