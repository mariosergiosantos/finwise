import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AuthController } from './auth.controller';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateMeSchema,
} from './auth.schema';

export async function authRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post('/register', {
    config: { rateLimit: { max: 3, timeWindow: '1 hour' } },
    schema: {
      tags: ['Auth'],
      summary: 'Registrar novo usuario',
      description: 'Cria um novo usuario. Rate limit: 3 req/hora.',
      body: registerSchema,
    },
  }, AuthController.register);

  typedApp.post('/login', {
    config: { rateLimit: { max: 5, timeWindow: '10 minutes' } },
    schema: {
      tags: ['Auth'],
      summary: 'Autenticar usuario',
      description: 'Realiza login. Retorna JWT no body e seta refresh token em cookie HttpOnly.',
      body: loginSchema,
    },
  }, AuthController.login);

  typedApp.post('/refresh', {
    config: { rateLimit: { max: 10, timeWindow: '10 minutes' } },
    schema: {
      tags: ['Auth'],
      summary: 'Renovar access token',
      description: 'Le o cookie refresh_token, rotaciona e retorna novo JWT. Rate limit: 10 req/10min.',
    },
  }, AuthController.refresh);

  typedApp.post('/logout', {
    schema: {
      tags: ['Auth'],
      summary: 'Encerrar sessao',
      description: 'Revoga o refresh token do cookie e apaga o cookie.',
    },
  }, AuthController.logout);

  typedApp.get('/me', {
    schema: {
      tags: ['Auth'],
      summary: 'Obter dados do usuario atual',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.me);

  typedApp.put('/me', {
    config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
    schema: {
      tags: ['Auth'],
      summary: 'Atualizar perfil do usuario',
      body: updateMeSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.updateMe);

  typedApp.put('/password', {
    config: { rateLimit: { max: 5, timeWindow: '1 hour' } },
    schema: {
      tags: ['Auth'],
      summary: 'Alterar senha',
      body: changePasswordSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.changePassword);

  typedApp.post('/avatar', {
    config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
    schema: {
      tags: ['Auth'],
      summary: 'Upload de avatar',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.uploadAvatar);
}
