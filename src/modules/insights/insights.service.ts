import { z } from 'zod';
import { aiAdapter } from '../../lib/ai-adapter';
import { prisma } from '../../lib/prisma';
import type { InsightRequest } from './insights.schema';

const insightPayloadSchema = z.object({
  summary: z.string().min(1),
  details: z.array(z.string()).optional(),
  recommendations: z.array(z.string()).optional(),
  score: z.number().min(0).max(100).optional(),
});

export type InsightPayload = z.infer<typeof insightPayloadSchema>;

export class InsightsService {
  private buildPromptForType(type: InsightRequest['type'], context: Record<string, unknown>): string {
    const contextJson = JSON.stringify(context, null, 2);

    const prompts: Record<InsightRequest['type'], string> = {
      spending_pattern: `
        Voce e um analista financeiro especialista em comportamento de gastos.
        Analise os dados de transacoes fornecidos e identifique padroes de gastos relevantes.

        Dados:
        ${contextJson}

        Retorne um objeto JSON com:
        {
          "summary": "Resumo conciso do padrao de gastos identificado (max 200 chars)",
          "details": ["detalhe 1", "detalhe 2", ...],
          "recommendations": ["recomendacao 1", "recomendacao 2", ...],
          "score": 0-100 (saude financeira estimada)
        }
        Apenas o JSON, sem texto adicional.
      `,
      budget_alert: `
        Voce e um consultor financeiro especialista em gestao de orcamentos.
        Analise o status dos orcamentos e identifique alertas relevantes.

        Dados:
        ${contextJson}

        Retorne um objeto JSON com:
        {
          "summary": "Alerta de orcamento conciso (max 200 chars)",
          "details": ["detalhe 1", "detalhe 2", ...],
          "recommendations": ["acao recomendada 1", "acao recomendada 2", ...]
        }
        Apenas o JSON, sem texto adicional.
      `,
      savings_opportunity: `
        Voce e um especialista em financas pessoais e otimizacao de gastos.
        Identifique oportunidades de economia com base nos dados fornecidos.

        Dados:
        ${contextJson}

        Retorne um objeto JSON com:
        {
          "summary": "Oportunidade de economia identificada (max 200 chars)",
          "details": ["detalhe 1", "detalhe 2", ...],
          "recommendations": ["acao de economia 1", "acao de economia 2", ...],
          "score": 0-100 (potencial de economia estimado)
        }
        Apenas o JSON, sem texto adicional.
      `,
      invoice_summary: `
        Voce e um especialista em analise de faturas e extratos financeiros.
        Gere um resumo estruturado dos dados de fatura fornecidos.

        Dados:
        ${contextJson}

        Retorne um objeto JSON com:
        {
          "summary": "Resumo executivo da fatura (max 200 chars)",
          "details": ["item relevante 1", "item relevante 2", ...],
          "recommendations": ["observacao ou alerta 1", "observacao ou alerta 2", ...]
        }
        Apenas o JSON, sem texto adicional.
      `,
    };

    return prompts[type];
  }

  private parseInsightResponse(responseText: string): InsightPayload {
    const jsonStart = responseText.indexOf('{');
    const jsonEnd = responseText.lastIndexOf('}');

    if (jsonStart === -1 || jsonEnd === -1) {
      throw new Error('Resposta da IA nao contem JSON valido');
    }

    const jsonStr = responseText.substring(jsonStart, jsonEnd + 1);
    const parsed = insightPayloadSchema.safeParse(JSON.parse(jsonStr));

    if (!parsed.success) {
      throw new Error(`Invalid AI insight payload: ${parsed.error.message}`);
    }

    return parsed.data;
  }

  async generateInsight(request: InsightRequest): Promise<{
    id: string;
    userId: string;
    type: string;
    payload: InsightPayload;
    generatedAt: Date;
    expiresAt: Date | null;
  }> {
    const prompt = this.buildPromptForType(request.type, request.context);

    const { text: responseText, provider, durationMs } = await aiAdapter.generate(prompt, { format: 'json' });
    console.info(`[Insights] Generated ${request.type} | provider=${provider} durationMs=${durationMs} userId=${request.userId}`);

    const payload = this.parseInsightResponse(responseText);

    // TTL de 24h para insights de padrão/economia; 1h para alertas; sem expiração para resumos de fatura
    const ttlHours: Record<InsightRequest['type'], number | null> = {
      spending_pattern: 24,
      budget_alert: 1,
      savings_opportunity: 24,
      invoice_summary: null,
    };
    const ttl = ttlHours[request.type];
    const expiresAt = ttl ? new Date(Date.now() + ttl * 60 * 60 * 1000) : null;

    const insight = await prisma.aiInsight.create({
      data: {
        userId: request.userId,
        type: request.type,
        payload: payload as any,
        expiresAt,
      },
    });

    return {
      id: insight.id,
      userId: insight.userId,
      type: insight.type,
      payload,
      generatedAt: insight.generatedAt,
      expiresAt: insight.expiresAt,
    };
  }

  async getRecentInsights(userId: string, type?: string, limit = 10) {
    const where: any = { userId };
    if (type) where.type = type;

    // Excluir insights expirados
    where.OR = [
      { expiresAt: null },
      { expiresAt: { gt: new Date() } },
    ];

    return prisma.aiInsight.findMany({
      where,
      orderBy: { generatedAt: 'desc' },
      take: limit,
    });
  }
}

export const insightsService = new InsightsService();
