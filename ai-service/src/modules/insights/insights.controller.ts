import type { FastifyReply, FastifyRequest } from 'fastify';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { insightsService } from './insights.service';
import { getInsightsQuerySchema, insightRequestSchema, type InsightRequest } from './insights.schema';

export async function generateInsightHandler(
  request: FastifyRequest<{ Body: Partial<InsightRequest> }>,
  reply: FastifyReply,
) {
  // Sem validação aqui, um userId ausente ou malformado chegaria direto ao service e
  // ao getInternalUserConsent, e o Prisma poderia vazar/gravar dados sob um userId
  // indevido (bug 15).
  const parsed = insightRequestSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ message: 'Validation Error', errors: parsed.error.issues });
  }

  const { userId } = parsed.data;

  // Verificar consentimento aiProcessing
  try {
    const consent = await getInternalUserConsent(userId);
    if (consent && !consent.aiProcessing) {
      return reply.status(403).send({ message: 'User has not consented to AI processing.' });
    }
  } catch (err) {
    request.log.error({ err, userId }, 'Auth service unavailable — blocking AI processing');
    return reply.status(503).send({ message: 'Não foi possível verificar o consentimento. Tente novamente.' });
  }

  try {
    const insight = await insightsService.generateInsight(parsed.data);
    return reply.status(201).send(insight);
  } catch (err) {
    request.log.error({ err, userId, type: parsed.data.type }, 'Failed to generate insight');
    return reply.status(500).send({ message: 'Failed to generate AI insight.' });
  }
}

export async function getInsightsHandler(
  request: FastifyRequest<{ Querystring: { userId?: string; type?: string; limit?: string } }>,
  reply: FastifyReply,
) {
  // Sem validação aqui, um userId ausente chegaria undefined ao service e o Prisma
  // ignoraria o filtro `where: { userId }`, devolvendo os insights de todos os
  // usuários (bug 15, mesmo padrão de /internal/financial-insights).
  const parsed = getInsightsQuerySchema.safeParse(request.query);
  if (!parsed.success) {
    return reply.status(400).send({ message: 'Validation Error', errors: parsed.error.issues });
  }

  const { userId, type, limit } = parsed.data;
  const insights = await insightsService.getRecentInsights(userId, type, limit ?? 10);
  return reply.status(200).send({ insights });
}
