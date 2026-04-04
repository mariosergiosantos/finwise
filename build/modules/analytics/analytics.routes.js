"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.analyticsRoutes = analyticsRoutes;
const analytics_controller_1 = require("./analytics.controller");
const verify_jwt_1 = require("../../middlewares/verify-jwt");
/**
 * Registra rotas para BI e Analytics.
 * Todas as rotas requerem o Token JWT do usuário.
 */
async function analyticsRoutes(app) {
    // Configura interceptação via Owner-Only access
    app.addHook('onRequest', verify_jwt_1.verifyJWT);
    // Endpoint: Análise Gastos Fixos vs. Variáveis (Regra 50-30-20)
    app.get('/financial-rule', analytics_controller_1.AnalyticsController.getFinancialRule);
    // Endpoint: Relatório de Recorrências e Assinaturas (SaaS Hunter)
    app.get('/subscriptions', analytics_controller_1.AnalyticsController.getSubscriptions);
    // Endpoint: Comparativo Orçado vs. Realizado (Variance Analysis)
    app.get('/budget-variance', analytics_controller_1.AnalyticsController.getBudgetVariance);
    // Endpoint: Insights de IA (Listar e Gerar)
    app.get('/ai-insights', analytics_controller_1.AnalyticsController.getInsights);
    app.post('/ai-insights/generate', analytics_controller_1.AnalyticsController.generateInsights);
}
