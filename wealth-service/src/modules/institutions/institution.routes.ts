import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { DATA_ROUTE_RATE_LIMIT } from '../../lib/rate-limit-policies';
import { checkFeature } from '../../middlewares/check-feature';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { InstitutionController } from './institution.controller';
import {
  createInstitutionSchema,
  createProductSchema,
  institutionParamsSchema,
  productParamsSchema,
  updateInstitutionSchema,
  updateProductSchema,
} from './institution.schema';

export async function institutionRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);
  // Patrimonio (investimentos, financiamentos e instituicoes) e exclusivo dos planos pagos.
  typedApp.addHook('preHandler', checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT));

  typedApp.get(
    '/',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Institutions'],
        summary: 'Listar instituições',
        security: [{ bearerAuth: [] }],
      },
    },
    InstitutionController.list,
  );

  typedApp.post(
    '/',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Institutions'],
        summary: 'Criar instituição',
        security: [{ bearerAuth: [] }],
        body: createInstitutionSchema,
      },
    },
    InstitutionController.create,
  );

  typedApp.put(
    '/:id',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Institutions'],
        summary: 'Atualizar instituição',
        security: [{ bearerAuth: [] }],
        params: institutionParamsSchema,
        body: updateInstitutionSchema,
      },
    },
    InstitutionController.update,
  );

  typedApp.delete(
    '/:id',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Institutions'],
        summary: 'Excluir instituição',
        security: [{ bearerAuth: [] }],
        params: institutionParamsSchema,
        body: z.any().optional(),
      },
    },
    InstitutionController.delete,
  );

  typedApp.post(
    '/:id/products',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Institutions'],
        summary: 'Adicionar produto à instituição',
        security: [{ bearerAuth: [] }],
        params: institutionParamsSchema,
        body: createProductSchema,
      },
    },
    InstitutionController.createProduct,
  );

  typedApp.put(
    '/:id/products/:productId',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Institutions'],
        summary: 'Atualizar produto de instituição',
        security: [{ bearerAuth: [] }],
        params: productParamsSchema,
        body: updateProductSchema,
      },
    },
    InstitutionController.updateProduct,
  );

  typedApp.delete(
    '/:id/products/:productId',
    {
      config: { rateLimit: DATA_ROUTE_RATE_LIMIT },
      schema: {
        tags: ['Institutions'],
        summary: 'Excluir produto de instituição',
        security: [{ bearerAuth: [] }],
        params: productParamsSchema,
        body: z.any().optional(),
      },
    },
    InstitutionController.deleteProduct,
  );
}
