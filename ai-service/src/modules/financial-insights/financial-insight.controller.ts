import type { FastifyReply, FastifyRequest } from 'fastify';
import { coreFinanceServiceClient } from '../../lib/core-finance-service.client';
import type { GenerateFinancialInsightsRequest } from './financial-insight.schema';
import { financialInsightsService } from './financial-insight.service';

// ─── Internal (service-to-service, called by core-finance-service) ────────────

export async function generateFinancialInsightsHandler(
  request: FastifyRequest<{ Body: GenerateFinancialInsightsRequest }>,
  reply: FastifyReply,
) {
  const { userId, context } = request.body;
  const insights = await financialInsightsService.generate(userId, context);
  return reply.status(200).send({ insights });
}

export async function getFinancialInsightsHandler(
  request: FastifyRequest<{ Querystring: { userId: string } }>,
  reply: FastifyReply,
) {
  const { userId } = request.query;
  const insights = await financialInsightsService.getRecent(userId);
  return reply.status(200).send({ insights });
}

// ─── Public (JWT-authenticated, called directly by the frontend) ──────────────

export async function listInsightsForUserHandler(request: FastifyRequest, reply: FastifyReply) {
  const user = request.user as { sub: string };
  const insights = await financialInsightsService.getRecent(user.sub);
  return reply.status(200).send(insights);
}

export async function generateInsightsForUserHandler(request: FastifyRequest, reply: FastifyReply) {
  const user = request.user as unknown as { sub: string; planType: string };

  if (user.planType === 'FREE') {
    return reply.status(402).send({ message: 'Insights de IA disponíveis apenas nos planos Pro e Família.' });
  }

  try {
    const context = await coreFinanceServiceClient.getAnalyticsContext(user.sub);
    const insights = await financialInsightsService.generate(user.sub, context as unknown as Record<string, unknown>);
    return reply.status(200).send(insights);
  } catch (err) {
    request.log.error({ err, userId: user.sub }, 'Failed to generate AI insights');
    return reply.status(500).send({ message: 'Erro ao gerar insights financeiros.' });
  }
}
