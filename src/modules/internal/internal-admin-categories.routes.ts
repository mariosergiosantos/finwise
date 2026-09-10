import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import {
  createSystemCategorySchema,
  systemCategoryParamSchema,
  updateSystemCategorySchema,
} from './internal-admin-categories.schema';
import { SystemCategoryService } from './internal-admin-categories.service';

export async function internalAdminCategoriesRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const service = new SystemCategoryService();

  typedApp.get('/', {
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
    schema: {
      tags: ['InternalAdmin', 'Internal'],
      summary: 'Listar arvore de categorias do sistema',
      description: 'Retorna todas as categorias do sistema (isSystem=true) organizadas em arvore com filhos.',
    },
  }, async (_request, reply) => {
    const categories = await service.listSystemCategories();
    return reply.send(categories);
  });

  typedApp.get('/:id', {
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
    schema: {
      tags: ['InternalAdmin', 'Internal'],
      summary: 'Buscar categoria do sistema por ID',
      params: systemCategoryParamSchema,
    },
  }, async (request, reply) => {
    const { id } = request.params;
    const category = await service.getSystemCategory(id);
    return reply.send(category);
  });

  typedApp.post('/', {
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
    schema: {
      tags: ['InternalAdmin', 'Internal'],
      summary: 'Criar categoria do sistema (SUPERADMIN)',
      body: createSystemCategorySchema,
    },
  }, async (request, reply) => {
    const category = await service.createSystemCategory(request.body);
    return reply.status(201).send(category);
  });

  typedApp.patch('/:id', {
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
    schema: {
      tags: ['InternalAdmin', 'Internal'],
      summary: 'Atualizar categoria do sistema',
      params: systemCategoryParamSchema,
      body: updateSystemCategorySchema,
    },
  }, async (request, reply) => {
    const { id } = request.params;
    const category = await service.updateSystemCategory(id, request.body);
    return reply.send(category);
  });

  typedApp.delete('/:id', {
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
    schema: {
      tags: ['InternalAdmin', 'Internal'],
      summary: 'Excluir categoria do sistema',
      description: 'Exclui a categoria do sistema se nao estiver em uso por transacoes e nao tiver subcategorias.',
      params: systemCategoryParamSchema,
      body: z.any().optional(),
    },
  }, async (request, reply) => {
    const { id } = request.params;
    await service.deleteSystemCategory(id);
    return reply.status(204).send();
  });
}
