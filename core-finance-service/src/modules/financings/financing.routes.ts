import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { scopeQuerySchema } from '../../lib/data-scope';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { DATA_ROUTE_RATE_LIMIT } from '../../lib/rate-limit-policies';
import { idParamSchema } from '../../lib/schemas';
import { checkFeature } from '../../middlewares/check-feature';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { FinancingController } from './financing.controller';
import {
  financingSchema,
  listFinancingsSchema,
  updateFinancingBalanceSchema,
  updateFinancingSchema,
} from './financing.schema';

export async function financingRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);
  // Patrimonio (investimentos, financiamentos e instituicoes) e exclusivo dos planos pagos.
  typedApp.addHook('preHandler', checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT));

  typedApp.get(
    '/',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Financings'],
        summary: 'Listar financiamentos',
        security: [{ bearerAuth: [] }],
        querystring: listFinancingsSchema,
      },
    },
    FinancingController.list,
  );

  typedApp.get(
    '/summary',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Financings'],
        summary: 'Resumo de financiamentos',
        security: [{ bearerAuth: [] }],
        querystring: scopeQuerySchema,
      },
    },
    FinancingController.summary,
  );

  typedApp.get(
    '/:id',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Financings'],
        summary: 'Buscar financiamento por ID',
        security: [{ bearerAuth: [] }],
        params: idParamSchema,
      },
    },
    FinancingController.getById,
  );

  typedApp.post(
    '/',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Financings'],
        summary: 'Criar financiamento',
        security: [{ bearerAuth: [] }],
        body: financingSchema,
      },
    },
    FinancingController.create,
  );

  typedApp.put(
    '/:id',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Financings'],
        summary: 'Atualizar financiamento',
        security: [{ bearerAuth: [] }],
        params: idParamSchema,
        body: updateFinancingSchema,
      },
    },
    FinancingController.update,
  );

  typedApp.delete(
    '/:id',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Financings'],
        summary: 'Excluir financiamento',
        security: [{ bearerAuth: [] }],
        params: idParamSchema,
        body: z.any().optional(),
      },
    },
    FinancingController.delete,
  );

  typedApp.post(
    '/:id/balance',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Financings'],
        summary: 'Atualizar saldo devedor',
        security: [{ bearerAuth: [] }],
        params: idParamSchema,
        body: updateFinancingBalanceSchema,
      },
    },
    FinancingController.updateBalance,
  );
}
