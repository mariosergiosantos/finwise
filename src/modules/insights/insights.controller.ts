import type { FastifyReply, FastifyRequest } from 'fastify';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { insightsService } from './insights.service';
import type { InsightRequest } from './insights.schema';

export async function generateInsightHandler(
  request: FastifyRequest<{ Body: InsightRequest }>,
  reply: FastifyReply,
) {
  const { userId } = request.body;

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
    const insight = await insightsService.generateInsight(request.body);
    return reply.status(201).send(insight);
  } catch (err) {
    request.log.error({ err, userId, type: request.body.type }, 'Failed to generate insight');
    return reply.status(500).send({ message: 'Failed to generate AI insight.' });
  }
}

export async function getInsightsHandler(
  request: FastifyRequest<{ Querystring: { userId: string; type?: string; limit?: number } }>,
  reply: FastifyReply,
) {
  const { userId, type, limit } = request.query;

  const insights = await insightsService.getRecentInsights(userId, type, limit ?? 10);
  return reply.status(200).send({ insights });
}
