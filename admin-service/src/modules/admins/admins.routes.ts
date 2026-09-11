import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { adminsController } from './admins.controller';
import {
  adminIdParamSchema,
  adminResponseSchema,
  createAdminSchema,
  resetPasswordSchema,
  updateAdminSchema,
} from './admins.schema';
import { verifyAdminJWT, requireSuperAdmin } from '../../middlewares/verify-admin-jwt';

export async function adminsRoutes(app: FastifyInstance): Promise<void> {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.get('/', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Administradores'],
      summary: 'Listar administradores',
      security: [{ bearerAuth: [] }],
      response: { 200: z.array(adminResponseSchema) },
    },
  }, adminsController.list.bind(adminsController));

  server.get('/:id', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Administradores'],
      summary: 'Buscar administrador por ID',
      security: [{ bearerAuth: [] }],
      params: adminIdParamSchema,
      response: {
        200: adminResponseSchema,
        404: z.object({ message: z.string() }),
      },
    },
  }, adminsController.getById.bind(adminsController));

  server.post('/', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Administradores'],
      summary: 'Criar administrador',
      security: [{ bearerAuth: [] }],
      body: createAdminSchema,
      response: {
        201: adminResponseSchema,
        409: z.object({ message: z.string() }),
      },
    },
  }, adminsController.create.bind(adminsController));

  server.patch('/:id', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Administradores'],
      summary: 'Atualizar role ou status do administrador',
      security: [{ bearerAuth: [] }],
      params: adminIdParamSchema,
      body: updateAdminSchema,
      response: {
        200: adminResponseSchema,
        404: z.object({ message: z.string() }),
        422: z.object({ message: z.string() }),
      },
    },
  }, adminsController.update.bind(adminsController));

  server.post('/:id/reset-password', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Administradores'],
      summary: 'Redefinir senha de administrador',
      security: [{ bearerAuth: [] }],
      params: adminIdParamSchema,
      body: resetPasswordSchema,
      response: {
        200: z.object({ message: z.string() }),
        404: z.object({ message: z.string() }),
      },
    },
  }, adminsController.resetPassword.bind(adminsController));
}
