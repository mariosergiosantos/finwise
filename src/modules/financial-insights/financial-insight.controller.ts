import type { FastifyReply, FastifyRequest } from 'fastify';
import type { GenerateFinancialInsightsRequest } from './financial-insight.schema';
import { financialInsightsService } from './financial-insight.service';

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
