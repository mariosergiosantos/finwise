import { aiAdapter } from "../../lib/ai-adapter";
import { supabase, getUserSupabase } from "../../lib/supabase";
import type pino from 'pino';
import { createLogger } from "../../lib/logger";


export interface CategorizationResult {
  categoryId?: string;
  categoryName: string;
  subCategoryId?: string;
  subCategoryName?: string;
  confidence: number;
}

interface ExtractedTransaction {
  description: string;
  amount: number;
  date?: string;
}

export interface ExistingCategory {
  id: string;
  name: string;
  parent_id?: string | null;
}

export class TransactionAIService {
  private logger: any;

  constructor(logger?: pino.Logger) {
    this.logger = logger ? createLogger(logger, 'transaction-ai-service') : null;
  }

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
