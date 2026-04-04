"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AnalyticsController = void 0;
const analytics_service_1 = require("./analytics.service");
const analyticsService = new analytics_service_1.AnalyticsService();
class AnalyticsController {
    /**
     * GET /analytics/financial-rule?month=X&year=Y
     */
    static async getFinancialRule(request, reply) {
        const { month, year } = request.query;
        const userId = request.user.sub;
        const now = new Date();
        const targetMonth = month ? parseInt(month) : now.getMonth() + 1;
        const targetYear = year ? parseInt(year) : now.getFullYear();
        try {
            const user = request.user;
            const result = await analyticsService.getRule503020(user.sub, targetMonth, targetYear, user.token);
            return reply.send(result);
        }
        catch (error) {
            request.log.error(error);
            return reply.status(500).send({ message: 'Error calculating 50-30-20 rule' });
        }
    }
    /**
     * GET /analytics/subscriptions
     */
    static async getSubscriptions(request, reply) {
        const userId = request.user.sub;
        try {
            const user = request.user;
            const result = await analyticsService.getSaaSHunter(user.sub, user.token);
            return reply.send(result);
        }
        catch (error) {
            request.log.error(error);
            return reply.status(500).send({ message: 'Error identifying active subscriptions' });
        }
    }
    /**
     * GET /analytics/budget-variance?month=X&year=Y
     */
    static async getBudgetVariance(request, reply) {
        const { month, year } = request.query;
        const userId = request.user.sub;
        const now = new Date();
        const targetMonth = month ? parseInt(month) : now.getMonth() + 1;
        const targetYear = year ? parseInt(year) : now.getFullYear();
        try {
            const user = request.user;
            const result = await analyticsService.getBudgetVariance(user.sub, targetMonth, targetYear, user.token);
            return reply.send(result);
        }
        catch (error) {
            request.log.error(error);
            return reply.status(500).send({ message: 'Error calculating budget variance' });
        }
    }
    /**
     * POST /analytics/ai-insights/generate
     */
    static async generateInsights(request, reply) {
        try {
            const user = request.user;
            const insights = await analyticsService.generateAIInsights(user.sub, user.token);
            return reply.send(insights);
        }
        catch (error) {
            request.log.error(error);
            return reply.status(500).send({ message: 'Error generating AI insights' });
        }
    }
    /**
     * GET /analytics/ai-insights
     */
    static async getInsights(request, reply) {
        try {
            const user = request.user;
            const insights = await analyticsService.getAIInsights(user.sub, user.token);
            return reply.send(insights);
        }
        catch (error) {
            request.log.error(error);
            return reply.status(500).send({ message: 'Error fetching AI insights' });
        }
    }
}
exports.AnalyticsController = AnalyticsController;
