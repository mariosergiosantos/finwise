import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { CategoryController } from './category.controller';
import {
  categoryParamsSchema,
  categoryVisibilityBodySchema,
  categoryVisibilityParamsSchema,
  createCategorySchema,
  updateCategorySchema,
} from './category.schema';

export async function categoryRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Categories'],
      summary: 'Listar categorias',
      description: 'Retorna arvore de categorias do sistema e customizadas do usuario.',
      security: [{ bearerAuth: [] }],
    },
  }, CategoryController.list);

  typedApp.get('/:id', {
    schema: {
      tags: ['Categories'],
      summary: 'Buscar categoria por ID',
      security: [{ bearerAuth: [] }],
      params: categoryParamsSchema,
    },
  }, CategoryController.getById);

  typedApp.post('/', {
    schema: {
      tags: ['Categories'],
      summary: 'Criar categoria customizada',
      security: [{ bearerAuth: [] }],
      body: createCategorySchema,
    },
  }, CategoryController.create);

  typedApp.put('/:id', {
    schema: {
      tags: ['Categories'],
      summary: 'Atualizar categoria customizada',
      security: [{ bearerAuth: [] }],
      params: categoryParamsSchema,
      body: updateCategorySchema,
    },
  }, CategoryController.update);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Categories'],
      summary: 'Remover categoria customizada',
      security: [{ bearerAuth: [] }],
      params: categoryParamsSchema,
      body: z.any().optional(),
    },
  }, CategoryController.delete);

  typedApp.get('/visibility', {
    schema: {
      tags: ['Categories'],
      summary: 'Listar preferencias de visibilidade das categorias de sistema',
      security: [{ bearerAuth: [] }],
    },
  }, CategoryController.getVisibility);

  typedApp.patch('/system/:id/visibility', {
    schema: {
      tags: ['Categories'],
      summary: 'Ocultar ou mostrar categoria de sistema',
      security: [{ bearerAuth: [] }],
      params: categoryVisibilityParamsSchema,
      body: categoryVisibilityBodySchema,
    },
  }, CategoryController.setVisibility);
}
