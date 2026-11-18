import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { resolveDataScope, scopeQuerySchema, type DataScope } from '../../lib/data-scope';
import { AnalyticsService } from './analytics.service';
import { analyticsQuerySchema, summaryQuerySchema } from './analytics.schema';
import { incomePlanService } from '../income-plan/income-plan.service';
import { updateIncomePlanSchema, type UpdateIncomePlanInput } from '../income-plan/income-plan.schema';

let analyticsService: AnalyticsService | null = null;

function getAnalyticsService() {
  if (!analyticsService) {
    analyticsService = new AnalyticsService();
  }

  return analyticsService;
}

/** Resolvido fora do try dos handlers para que 403/503 de escopo nao virem 500. */
async function scopeFor(request: FastifyRequest): Promise<DataScope> {
  const { scope } = scopeQuerySchema.parse(request.query ?? {});
  return resolveDataScope((request.user as { sub: string }).sub, scope);
}

export class AnalyticsController {
  static async getFinancialRule(
    request: FastifyRequest<{ Querystring: z.infer<typeof analyticsQuerySchema> }>,
    reply: FastifyReply,
  ) {
    const scope = await scopeFor(request);
    try {
      const { month, year } = analyticsQuerySchema.parse(request.query);
      const result = await getAnalyticsService().getRule503020(scope, month, year);
      return reply.send(result);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error calculating 50-30-20 rule' });
    }
  }

  static async getSubscriptions(request: FastifyRequest, reply: FastifyReply) {
    const scope = await scopeFor(request);
    try {
      const result = await getAnalyticsService().getSaaSHunter(scope);
      return reply.send(result);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error identifying active subscriptions' });
    }
  }

  static async getBudgetVariance(
    request: FastifyRequest<{ Querystring: z.infer<typeof analyticsQuerySchema> }>,
    reply: FastifyReply,
  ) {
    const scope = await scopeFor(request);
    try {
      const { month, year } = analyticsQuerySchema.parse(request.query);
      const result = await getAnalyticsService().getBudgetVariance(scope, month, year);
      return reply.send(result);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error calculating budget variance' });
    }
  }

  static async getBudgetSpending(
    request: FastifyRequest<{ Querystring: z.infer<typeof analyticsQuerySchema> }>,
    reply: FastifyReply,
  ) {
    const scope = await scopeFor(request);
    try {
      const { month, year } = analyticsQuerySchema.parse(request.query);
      const result = await getAnalyticsService().getBudgetSpending(scope, month, year);
      return reply.send(result);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error fetching budget spending' });
    }
  }

  static async getSummary(request: FastifyRequest, reply: FastifyReply) {
    const scope = await scopeFor(request);
    const { month, year } = summaryQuerySchema.parse(request.query ?? {});
    try {
      const result = await getAnalyticsService().getSummary(scope, month, year);
      return reply.send(result);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error fetching analytics summary' });
    }
  }

  static async getOverview(
    request: FastifyRequest<{ Querystring: z.infer<typeof analyticsQuerySchema> }>,
    reply: FastifyReply,
  ) {
    const scope = await scopeFor(request);
    try {
      const { month, year } = analyticsQuerySchema.parse(request.query);
      const result = await getAnalyticsService().getOverview(scope, month, year);
      return reply.send(result);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error fetching analytics overview' });
    }
  }

  static async getIncomePlan(request: FastifyRequest, reply: FastifyReply) {
    const userId = (request.user as { sub: string }).sub;
    try {
      return reply.send(await incomePlanService.get(userId));
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error fetching income plan' });
    }
  }

  static async updateIncomePlan(
    request: FastifyRequest<{ Body: UpdateIncomePlanInput }>,
    reply: FastifyReply,
  ) {
    const userId = (request.user as { sub: string }).sub;
    const input = updateIncomePlanSchema.parse(request.body);
    try {
      return reply.send(await incomePlanService.update(userId, input));
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error saving income plan' });
    }
  }
}
