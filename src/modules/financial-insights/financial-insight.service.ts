import { z } from 'zod';
import { aiAdapter } from '../../lib/ai-adapter';
import { prisma } from '../../lib/prisma';
import { financialInsightItemSchema } from './financial-insight.schema';

const aiInsightArraySchema = z.array(financialInsightItemSchema).min(1).max(4);

export class FinancialInsightsService {
  async generate(userId: string, context: Record<string, unknown>) {
    const prompt = `
      Atue como um Especialista em Financas Pessoais de alto nivel. Analise os seguintes dados do usuario:
      ${JSON.stringify(context, null, 2)}

      Com base nesses dados, gere de 2 a 4 insights financeiros curtos e impactantes para ajudar o usuario a melhorar sua vida financeira.
      O seu objetivo e ser didatico e pratico.

      Retorne APENAS um JSON no formato de lista abaixo, sem texto adicional:
      [{
        "title": "Titulo curto (maximo 40 caracteres)",
        "description": "Explicacao do insight e dica pratica (maximo 140 caracteres)",
        "savingsAmount": 0,
        "type": "saving"
      }]
    `;

    const { text: responseText, provider, durationMs } = await aiAdapter.generate(prompt, { format: 'json' });
    console.info(`[FinancialInsights] Gerado | provider=${provider} durationMs=${durationMs} userId=${userId}`);

    const jsonContent = responseText.replace(/```json|```/g, '').trim();
    const jsonStart = jsonContent.indexOf('[');
    const jsonEnd = jsonContent.lastIndexOf(']');

    if (jsonStart === -1 || jsonEnd === -1) {
      throw new Error('IA não retornou array JSON válido para insights financeiros');
    }

    const insights = aiInsightArraySchema.parse(JSON.parse(jsonContent.substring(jsonStart, jsonEnd + 1)));

    await prisma.financialInsight.deleteMany({ where: { userId } });

    await prisma.financialInsight.createMany({
      data: insights.map((insight) => ({
        userId,
        title: insight.title,
        description: insight.description,
        savingsAmount: insight.savingsAmount ?? 0,
        type: insight.type ?? 'tip',
      })),
    });

    return prisma.financialInsight.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getRecent(userId: string) {
    return prisma.financialInsight.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }
}

export const financialInsightsService = new FinancialInsightsService();
