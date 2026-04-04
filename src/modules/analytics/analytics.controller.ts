import type { FastifyReply, FastifyRequest } from 'fastify';
import { AnalyticsService } from './analytics.service';

const analyticsService = new AnalyticsService();

export class AnalyticsController {
  /**
   * GET /analytics/financial-rule?month=X&year=Y
   */
  static async getFinancialRule(request: FastifyRequest, reply: FastifyReply) {
    const { month, year } = request.query as { month?: string, year?: string };
    const userId = (request.user as any).sub;

    const now = new Date();
    const targetMonth = month ? parseInt(month) : now.getMonth() + 1;
    const targetYear = year ? parseInt(year) : now.getFullYear();

    try {
      const user = request.user as { sub: string, token: string };
      const result = await analyticsService.getRule503020(user.sub, targetMonth, targetYear, user.token);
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
    const userId = (request.user as any).sub;

    try {
      const user = request.user as { sub: string, token: string };
      const result = await analyticsService.getSaaSHunter(user.sub, user.token);
      return reply.send(result);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error identifying active subscriptions' });
    }
  }

  /**
   * GET /analytics/budget-variance?month=X&year=Y
   */
  static async getBudgetVariance(request: FastifyRequest, reply: FastifyReply) {
    const { month, year } = request.query as { month?: string, year?: string };
    const userId = (request.user as any).sub;

    const now = new Date();
    const targetMonth = month ? parseInt(month) : now.getMonth() + 1;
    const targetYear = year ? parseInt(year) : now.getFullYear();

    try {
      const user = request.user as { sub: string, token: string };
      const result = await analyticsService.getBudgetVariance(user.sub, targetMonth, targetYear, user.token);
      return reply.send(result);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error calculating budget variance' });
    }
  }

  /**
   * POST /analytics/ai-insights/generate
   */
  static async generateInsights(request: FastifyRequest, reply: FastifyReply) {
    try {
      const user = request.user as { sub: string, token: string };
      const insights = await analyticsService.generateAIInsights(user.sub, user.token);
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
      const user = request.user as { sub: string, token: string };
      const insights = await analyticsService.getAIInsights(user.sub, user.token);
      return reply.send(insights);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error fetching AI insights' });
    }
  }
}

