import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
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

  typedApp.get(
    '/',
    {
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
