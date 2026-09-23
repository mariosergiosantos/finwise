import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { scopeQuerySchema } from '../../lib/data-scope';
import { idParamSchema } from '../../lib/schemas';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { FinancingController } from './financing.controller';
import {
  financingSchema,
  listFinancingsSchema,
  updateFinancingSchema,
} from './financing.schema';

export async function financingRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get(
    '/',
    {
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
    '/:id/pay',
    {
      schema: {
        tags: ['Financings'],
        summary: 'Registrar pagamento de parcela',
        security: [{ bearerAuth: [] }],
        params: idParamSchema,
      },
    },
    FinancingController.payInstallment,
  );
}
