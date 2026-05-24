import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AnalyticsService } from './analytics.service';
import { analyticsQuerySchema } from './analytics.schema';

let analyticsService: AnalyticsService | null = null;

function getAnalyticsService() {
  if (!analyticsService) {
    analyticsService = new AnalyticsService();
  }

  return analyticsService;
}

export class AnalyticsController {
  static async getFinancialRule(
    request: FastifyRequest<{ Querystring: z.infer<typeof analyticsQuerySchema> }>,
    reply: FastifyReply,
  ) {
    try {
      const { month, year } = analyticsQuerySchema.parse(request.query);
      const user = request.user as { sub: string };
      const result = await getAnalyticsService().getRule503020(user.sub, month, year);
      return reply.send(result);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error calculating 50-30-20 rule' });
    }
  }

  static async getSubscriptions(request: FastifyRequest, reply: FastifyReply) {
    try {
      const user = request.user as { sub: string };
      const result = await getAnalyticsService().getSaaSHunter(user.sub);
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
    try {
      const { month, year } = analyticsQuerySchema.parse(request.query);
      const user = request.user as { sub: string };
      const result = await getAnalyticsService().getBudgetVariance(user.sub, month, year);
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
    try {
      const { month, year } = analyticsQuerySchema.parse(request.query);
      const user = request.user as { sub: string };
      const result = await getAnalyticsService().getBudgetSpending(user.sub, month, year);
      return reply.send(result);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error fetching budget spending' });
    }
  }

  static async getSummary(request: FastifyRequest, reply: FastifyReply) {
    try {
      const user = request.user as { sub: string };
      const result = await getAnalyticsService().getSummary(user.sub);
      return reply.send(result);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error fetching analytics summary' });
    }
  }

  static async generateInsights(request: FastifyRequest, reply: FastifyReply) {
    try {
      const user = request.user as { sub: string };
      const insights = await getAnalyticsService().generateAIInsights(user.sub);
      return reply.send(insights);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error generating AI insights' });
    }
  }

  static async getInsights(request: FastifyRequest, reply: FastifyReply) {
    try {
      const user = request.user as { sub: string };
      const insights = await getAnalyticsService().getAIInsights(user.sub);
      return reply.send(insights);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error fetching AI insights' });
    }
  }

  static async getOverview(
    request: FastifyRequest<{ Querystring: z.infer<typeof analyticsQuerySchema> }>,
    reply: FastifyReply,
  ) {
    try {
      const { month, year } = analyticsQuerySchema.parse(request.query);
      const user = request.user as { sub: string };
      const result = await getAnalyticsService().getOverview(user.sub, month, year);
      return reply.send(result);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error fetching analytics overview' });
    }
  }
}
