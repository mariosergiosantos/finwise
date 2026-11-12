import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { adminAuthController } from './admin-auth.controller';
import {
  forgotPasswordResponseSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  loginResponseSchema,
  refreshResponseSchema,
} from './admin-auth.schema';
import { verifyAdminJWT } from '../../middlewares/verify-admin-jwt';

export async function adminAuthRoutes(app: FastifyInstance): Promise<void> {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.post('/login', {
    config: { rateLimit: { max: 5, timeWindow: '10 minutes' } },
    schema: {
      tags: ['Auth'],
      summary: 'Login do administrador',
      description: 'Autentica o admin. Retorna accessToken no body e seta refresh token em cookie HttpOnly.',
      body: loginSchema,
      response: {
        200: loginResponseSchema,
        401: z.object({ message: z.string() }),
      },
    },
  }, adminAuthController.login.bind(adminAuthController));

  server.post('/refresh', {
    config: { rateLimit: { max: 30, timeWindow: '15 minutes' } },
    schema: {
      tags: ['Auth'],
      summary: 'Renovar token de acesso',
      description: 'Le cookie admin_refresh_token, rotaciona e emite novo accessToken.',
      response: {
        200: refreshResponseSchema,
        401: z.object({ message: z.string() }),
      },
    },
  }, adminAuthController.refresh.bind(adminAuthController));

  server.post('/forgot-password', {
    config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
    schema: {
      tags: ['Auth'],
      summary: 'Solicitar código de recuperação de senha',
      description: 'Envia por e-mail um código de 6 dígitos válido por 30 min. Responde 202 exista ou não o admin. '
        + 'Limites por e-mail: 1 envio a cada 60 s e 5 por hora (429 com Retry-After).',
      body: forgotPasswordSchema,
      response: {
        202: forgotPasswordResponseSchema,
        429: z.object({ message: z.string(), reason: z.enum(['cooldown', 'hourly_limit']), retryAfter: z.number() }),
        503: z.object({ message: z.string() }),
      },
    },
  }, adminAuthController.forgotPassword.bind(adminAuthController));

  server.post('/reset-password', {
    config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
    schema: {
      tags: ['Auth'],
      summary: 'Redefinir senha com o código de recuperação',
      description: 'Valida o código (uso único, até 5 tentativas), troca a senha, encerra todas as sessões e envia aviso por e-mail.',
      body: resetPasswordSchema,
      response: {
        400: z.object({ message: z.string() }),
        503: z.object({ message: z.string() }),
      },
    },
  }, adminAuthController.resetPassword.bind(adminAuthController));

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
      description: 'Revoga o refresh token do cookie e apaga o cookie.',
      security: [{ bearerAuth: [] }],
      response: {
        200: z.object({ message: z.string() }),
      },
    },
  }, adminAuthController.logout.bind(adminAuthController));
}
