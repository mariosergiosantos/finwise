"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.app = void 0;
const fastify_1 = __importDefault(require("fastify"));
const multipart_1 = __importDefault(require("@fastify/multipart"));
const jwt_1 = __importDefault(require("@fastify/jwt"));
const cors_1 = __importDefault(require("@fastify/cors"));
const env_1 = require("./config/env");
// Importacao das rotas
const auth_routes_1 = require("./modules/auth/auth.routes");
const transaction_routes_1 = require("./modules/transactions/transaction.routes");
const invoice_routes_1 = require("./modules/invoices/invoice.routes");
const analytics_routes_1 = require("./modules/analytics/analytics.routes");
const investment_routes_1 = require("./modules/investments/investment.routes");
const financing_routes_1 = require("./modules/financings/financing.routes");
exports.app = (0, fastify_1.default)({
    logger: env_1.env.NODE_ENV === 'development'
});
// Registra plugins principais
exports.app.register(cors_1.default, {
    origin: true, // Permite qualquer origem em desenvolvimento
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
});
exports.app.register(multipart_1.default, {
    limits: {
        fileSize: 10 * 1024 * 1024 // Limite de 10MB
    }
});
exports.app.register(jwt_1.default, {
    secret: env_1.env.JWT_SECRET
});
// Health API
exports.app.get('/health', async () => {
    return { status: 'ok', timestamp: new Date().toISOString() };
});
// Registro de rotas de dominio
exports.app.register(auth_routes_1.authRoutes, { prefix: '/auth' });
exports.app.register(transaction_routes_1.transactionRoutes, { prefix: '/transactions' });
exports.app.register(invoice_routes_1.invoiceRoutes, { prefix: '/invoices' });
exports.app.register(analytics_routes_1.analyticsRoutes, { prefix: '/analytics' });
exports.app.register(investment_routes_1.investmentRoutes, { prefix: '/investments' });
exports.app.register(financing_routes_1.financingRoutes, { prefix: '/financings' });
exports.app.setErrorHandler((error, _, reply) => {
    const err = error;
    if (err.validation) {
        return reply.status(400).send({ message: 'Validation Error', errors: err.validation });
    }
    if (env_1.env.NODE_ENV !== 'production') {
        exports.app.log.error(error);
    }
    return reply.status(500).send({ message: 'Internal Server Error' });
});
