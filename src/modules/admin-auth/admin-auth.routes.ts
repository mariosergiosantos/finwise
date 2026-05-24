import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { adminAuthController } from './admin-auth.controller';
import { loginSchema } from './admin-auth.schema';
import { verifyAdminJWT } from '../../middlewares/verify-admin-jwt';
import { z } from 'zod';

export async function adminAuthRoutes(app: FastifyInstance): Promise<void> {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.post('/login', {
    config: { rateLimit: { max: 5, timeWindow: '10 minutes' } },
    schema: {
      tags: ['Auth'],
      summary: 'Login do administrador',
      body: loginSchema,
      response: {
        200: z.object({
          accessToken: z.string(),
          admin: z.object({
            id: z.string(),
            email: z.string(),
            role: z.string(),
          }),
        }),
        401: z.object({ message: z.string() }),
      },
    },
  }, adminAuthController.login.bind(adminAuthController));

  server.get('/me', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Auth'],
      summary: 'Dados do admin autenticado',
      security: [{ bearerAuth: [] }],
      response: {
        200: z.object({
          id: z.string(),
          email: z.string(),
          role: z.string(),
          isActive: z.boolean(),
          lastLoginAt: z.date().nullable(),
        }),
      },
    },
  }, adminAuthController.getMe.bind(adminAuthController));

  server.post('/logout', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Auth'],
      summary: 'Logout do administrador',
      security: [{ bearerAuth: [] }],
      response: {
        200: z.object({ message: z.string() }),
      },
    },
  }, adminAuthController.logout.bind(adminAuthController));
}
