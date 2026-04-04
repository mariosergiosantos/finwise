import { ollamaClient, OLLAMA_MODEL } from "../../lib/ollama";
import { geminiModel } from "../../lib/gemini";

interface CategorizationResult {
  categoryId?: string;
  categoryName: string;
  subCategoryId?: string;
  subCategoryName?: string;
  confidence: number;
}

interface ExistingCategory {
  id: string;
  name: string;
  parent_id?: string | null;
}

export class TransactionAIService {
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
      // --- Tenta usando Gemini ---
      try {
        const result = await geminiModel.generateContent(prompt);
        const responseText = result.response.text().trim();
        return this.parseAIResponse(responseText);
      } catch (geminiError: any) {
        // Verifica se é erro de "Too Many Requests" (429) ou cota
        const isRateLimit = 
          geminiError.message?.includes('429') || 
          geminiError.message?.includes('Too Many Requests') ||
          geminiError.status === 429;

        if (isRateLimit) {
          console.warn("Gemini atingiu limite de requests (429). Iniciando fallback para Ollama...");
          return await this.categorizeViaOllama(prompt, cleanedDescription);
        }
        
        throw geminiError; // Se for outro erro, sobe para o catch externo
      }
    } catch (error) {
      console.error("Falha final ao categorizar via AI:", error);
      // Retorna uma classificação padrão caso ambas as IAs falhem
      return {
        categoryName: "Outros",
        subCategoryName: "Geral",
        confidence: 0
      };
    }
  }

  /**
   * Helper para chamar o Ollama diretamente
   */
  private async categorizeViaOllama(prompt: string, description: string): Promise<CategorizationResult> {
    try {
      console.log("Executando via Ollama para:", description);
      const response = await ollamaClient.generate({
        model: OLLAMA_MODEL,
        prompt: prompt,
        stream: false,
        format: 'json'
      });
      
      return this.parseAIResponse(response.response.trim());
    } catch (error) {
      console.error("Falha ao categorizar via Ollama:", error);
      throw error;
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
