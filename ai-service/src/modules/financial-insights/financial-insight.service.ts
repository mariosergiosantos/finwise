import { aiAdapter } from '../../lib/ai-adapter';
import { prisma } from '../../lib/prisma';
import { InvalidAiResponseError } from './financial-insight.errors';
import {
  FINANCIAL_INSIGHT_TYPES,
  financialInsightItemSchema,
  type FinancialInsightItem,
} from './financial-insight.schema';

const MAX_INSIGHTS = 4;
const ALLOWED_TYPES = FINANCIAL_INSIGHT_TYPES.map((type) => `"${type}"`).join(', ');

export class FinancialInsightsService {
  async generate(userId: string, context: Record<string, unknown>) {
    const prompt = `
      Atue como um Especialista em Financas Pessoais de alto nivel. Analise os seguintes dados do usuario:
      ${JSON.stringify(context, null, 2)}

      Com base nesses dados, gere de 2 a 4 insights financeiros curtos e impactantes para ajudar o usuario a melhorar sua vida financeira.
      O seu objetivo e ser didatico e pratico.

      Regras de cada item:
      - "title": texto curto, maximo 40 caracteres.
      - "description": explicacao do insight e dica pratica, maximo 140 caracteres.
      - "savingsAmount": numero maior ou igual a 0 (economia estimada em reais; use 0 se nao houver).
      - "type": exatamente um destes valores: ${ALLOWED_TYPES}.
        Use "saving" para economia possivel, "alert" para risco ou gasto fora do padrao e "tip" para dica geral.

      Retorne APENAS um JSON no formato de lista abaixo, sem texto adicional:
      [{
        "title": "Titulo curto",
        "description": "Explicacao do insight e dica pratica",
        "savingsAmount": 0,
        "type": "tip"
      }]
    `;

    const { text: responseText, provider, durationMs } = await aiAdapter.generate(prompt, { format: 'json' });
    const { insights, discarded } = parseAiInsights(responseText);
    console.info(
      `[FinancialInsights] Gerado | provider=${provider} durationMs=${durationMs} userId=${userId} itens=${insights.length} descartados=${discarded}`,
    );

    await prisma.financialInsight.deleteMany({ where: { userId } });

    await prisma.financialInsight.createMany({
      data: insights.map((insight) => ({
        userId,
        title: insight.title,
        description: insight.description,
        savingsAmount: insight.savingsAmount,
        type: insight.type,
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

/**
 * JSON de IA não é confiável: extrai o array, valida item a item e descarta o que
 * não cumpre o contrato. Só falha (InvalidAiResponseError) se não sobrar nenhum item.
 */
function parseAiInsights(responseText: string): { insights: FinancialInsightItem[]; discarded: number } {
  const jsonContent = responseText.replace(/```json|```/g, '').trim();
  const jsonStart = jsonContent.indexOf('[');
  const jsonEnd = jsonContent.lastIndexOf(']');

  if (jsonStart === -1 || jsonEnd === -1) {
    throw new InvalidAiResponseError('resposta sem array JSON');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonContent.substring(jsonStart, jsonEnd + 1));
  } catch {
    throw new InvalidAiResponseError('array JSON malformado');
  }

  if (!Array.isArray(parsed)) {
    throw new InvalidAiResponseError('resposta não é um array');
  }

  const valid = parsed.flatMap((item) => {
    const result = financialInsightItemSchema.safeParse(item);
    return result.success ? [result.data] : [];
  });

  if (valid.length === 0) {
    throw new InvalidAiResponseError('nenhum item válido');
  }

  return { insights: valid.slice(0, MAX_INSIGHTS), discarded: parsed.length - valid.length };
}

export const financialInsightsService = new FinancialInsightsService();
