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
  /**
   * GET /analytics/financial-rule?month=X&year=Y
   */
  static async getFinancialRule(
    request: FastifyRequest<{ Querystring: z.infer<typeof analyticsQuerySchema> }>,
    reply: FastifyReply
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

  /**
   * GET /analytics/subscriptions
   */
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

  /**
   * GET /analytics/budget-variance?month=X&year=Y
   */
  static async getBudgetVariance(
    request: FastifyRequest<{ Querystring: z.infer<typeof analyticsQuerySchema> }>,
    reply: FastifyReply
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

  /**
   * GET /analytics/budget-spending?month=X&year=Y
   */
  static async getBudgetSpending(
    request: FastifyRequest<{ Querystring: z.infer<typeof analyticsQuerySchema> }>,
    reply: FastifyReply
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

  /**
   * GET /analytics/summary
   */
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

  /**
   * POST /analytics/ai-insights/generate
   */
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

  /**
   * GET /analytics/ai-insights
   */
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

  /**
   * GET /analytics/overview?month=X&year=Y
   */
  static async getOverview(
    request: FastifyRequest<{ Querystring: z.infer<typeof analyticsQuerySchema> }>,
    reply: FastifyReply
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
