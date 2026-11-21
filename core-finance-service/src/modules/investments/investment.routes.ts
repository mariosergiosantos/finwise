import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { DATA_ROUTE_RATE_LIMIT } from '../../lib/rate-limit-policies';
import { idParamSchema } from '../../lib/schemas';
import { checkFeature } from '../../middlewares/check-feature';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { InvestmentController } from './investment.controller';
import { InvestmentMovementController } from './investment-movement.controller';
import { createInvestmentMovementSchema, investmentMovementParamsSchema } from './investment-movement.schema';
import {
  investmentSchema,
  listInvestmentsSchema,
  summaryInvestmentsSchema,
  updateInvestmentSchema,
} from './investment.schema';

export async function investmentRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);
  // Patrimonio (investimentos, financiamentos e instituicoes) e exclusivo dos planos pagos.
  typedApp.addHook('preHandler', checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT));

  typedApp.get(
    '/',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Investments'],
        summary: 'Listar investimentos',
        security: [{ bearerAuth: [] }],
        querystring: listInvestmentsSchema,
      },
    },
    InvestmentController.list,
  );

  typedApp.get(
    '/summary',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Investments'],
        summary: 'Resumo de investimentos',
        security: [{ bearerAuth: [] }],
        querystring: summaryInvestmentsSchema,
      },
    },
    InvestmentController.summary,
  );

  typedApp.get(
    '/:id',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Investments'],
        summary: 'Buscar investimento por ID',
        security: [{ bearerAuth: [] }],
        params: idParamSchema,
      },
    },
    InvestmentController.getById,
  );

  typedApp.post(
    '/',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Investments'],
        summary: 'Criar investimento',
        security: [{ bearerAuth: [] }],
        body: investmentSchema,
      },
    },
    InvestmentController.create,
  );

  typedApp.put(
    '/:id',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Investments'],
        summary: 'Atualizar investimento',
        security: [{ bearerAuth: [] }],
        params: idParamSchema,
        body: updateInvestmentSchema,
      },
    },
    InvestmentController.update,
  );

  typedApp.delete(
    '/:id',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Investments'],
        summary: 'Excluir investimento',
        security: [{ bearerAuth: [] }],
        params: idParamSchema,
        body: z.any().optional(),
      },
    },
    InvestmentController.delete,
  );

  typedApp.get(
    '/:id/movements',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Investments'],
        summary: 'Listar aportes, resgates e rendimentos do investimento',
        security: [{ bearerAuth: [] }],
        params: idParamSchema,
      },
    },
    InvestmentMovementController.list,
  );

  typedApp.post(
    '/:id/movements',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Investments'],
        summary: 'Registrar aporte, resgate, rendimento ou perda',
        security: [{ bearerAuth: [] }],
        params: idParamSchema,
        body: createInvestmentMovementSchema,
      },
    },
    InvestmentMovementController.create,
  );

  typedApp.delete(
    '/:id/movements/:movementId',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Investments'],
        summary: 'Desfazer um movimento do investimento',
        security: [{ bearerAuth: [] }],
        params: investmentMovementParamsSchema,
        body: z.any().optional(),
      },
    },
    InvestmentMovementController.delete,
  );
}
