import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { defaultCategoriesService } from './default-categories.service';
import {
  categoryIdParamSchema,
  createDefaultCategorySchema,
  updateDefaultCategorySchema,
} from './default-categories.schema';
import { verifyAdminJWT, requireSuperAdmin } from '../../middlewares/verify-admin-jwt';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';

const categoryShape = z.object({
  id: z.string().uuid(),
  name: z.string(),
  parentId: z.string().uuid().nullable(),
  ruleType: z.string().nullable(),
  transactionType: z.string().nullable(),
  icon: z.string().nullable(),
  color: z.string().nullable(),
  isSystem: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  children: z.array(z.any()).optional(),
});

export async function defaultCategoriesRoutes(app: FastifyInstance): Promise<void> {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.get('/', {
    preHandler: [verifyAdminJWT],
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Categorias Padrão'],
      summary: 'Listar categorias padrão do sistema',
      security: [{ bearerAuth: [] }],
      response: { 200: z.array(categoryShape) },
    },
  }, async (request, reply) => {
    const admin = request.user as AdminJwtPayload;
    const categories = await defaultCategoriesService.listCategories({ id: admin.sub, role: admin.role });
    reply.send(categories);
  });

  server.get('/:id', {
    preHandler: [verifyAdminJWT],
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Categorias Padrão'],
      summary: 'Buscar categoria padrão por ID',
      security: [{ bearerAuth: [] }],
      params: categoryIdParamSchema,
      response: {
        200: categoryShape,
        404: z.object({ message: z.string() }),
      },
    },
  }, async (request, reply) => {
    const admin = request.user as AdminJwtPayload;
    const category = await defaultCategoriesService.getCategory(request.params.id, { id: admin.sub, role: admin.role });
    reply.send(category);
  });

  server.post('/', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Categorias Padrão'],
      summary: 'Criar categoria padrão do sistema',
      security: [{ bearerAuth: [] }],
      body: createDefaultCategorySchema,
      response: {
        201: categoryShape,
      },
    },
  }, async (request, reply) => {
    const admin = request.user as AdminJwtPayload;
    const category = await defaultCategoriesService.createCategory(request.body, { id: admin.sub, role: admin.role }, request.ip);
    reply.status(201).send(category);
  });

  server.patch('/:id', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Categorias Padrão'],
      summary: 'Atualizar categoria padrão',
      security: [{ bearerAuth: [] }],
      params: categoryIdParamSchema,
      body: updateDefaultCategorySchema,
      response: {
        200: categoryShape,
        404: z.object({ message: z.string() }),
      },
    },
  }, async (request, reply) => {
    const admin = request.user as AdminJwtPayload;
    const category = await defaultCategoriesService.updateCategory(request.params.id, request.body, { id: admin.sub, role: admin.role }, request.ip);
    reply.send(category);
  });

  server.delete('/:id', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Categorias Padrão'],
      summary: 'Excluir categoria padrão',
      description: 'Retorna 409 se a categoria estiver em uso ou tiver subcategorias.',
      security: [{ bearerAuth: [] }],
      params: categoryIdParamSchema,
      response: {
        204: z.null(),
        404: z.object({ message: z.string() }),
        409: z.object({ message: z.string() }),
      },
    },
  }, async (request, reply) => {
    const admin = request.user as AdminJwtPayload;
    await defaultCategoriesService.deleteCategory(request.params.id, { id: admin.sub, role: admin.role }, request.ip);
    reply.status(204).send(null);
  });
}
