import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { CategoryController } from './category.controller';
import { categoryParamsSchema, createCategorySchema, updateCategorySchema } from './category.schema';

export async function categoryRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Categories'],
      summary: 'Listar categorias',
      description: 'Retorna árvore de categorias do sistema e customizadas do usuário.',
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
}
