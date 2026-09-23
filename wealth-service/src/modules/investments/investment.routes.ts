import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { scopeQuerySchema } from '../../lib/data-scope';
import { idParamSchema } from '../../lib/schemas';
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

  typedApp.get(
    '/',
    {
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
