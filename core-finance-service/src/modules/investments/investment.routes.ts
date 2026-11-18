import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { scopeQuerySchema } from '../../lib/data-scope';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { DATA_ROUTE_RATE_LIMIT } from '../../lib/rate-limit-policies';
import { idParamSchema } from '../../lib/schemas';
import { checkFeature } from '../../middlewares/check-feature';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { InvestmentController } from './investment.controller';
import {
  investmentSchema,
  listInvestmentsSchema,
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
        querystring: scopeQuerySchema,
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
}
