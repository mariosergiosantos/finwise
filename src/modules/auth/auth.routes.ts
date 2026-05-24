import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AuthController } from './auth.controller';
import {
  changePasswordSchema,
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  updateCurrentPlanSchema,
  updateMeSchema,
} from './auth.schema';

export async function authRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post('/register', {
    config: {
      rateLimit: {
        max: 3,
        timeWindow: '1 hour',
      },
    },
    schema: {
      tags: ['Auth'],
      summary: 'Registrar novo usuario',
      description: 'Cria um novo usuario com email e senha. Rate limit: 3 req/hora.',
      body: registerSchema,
    },
  }, AuthController.register);

  typedApp.post('/login', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '10 minutes',
      },
    },
    schema: {
      tags: ['Auth'],
      summary: 'Autenticar usuario',
      description: 'Realiza login e retorna um JWT + refresh token. Rate limit: 5 req/10min.',
      body: loginSchema,
    },
  }, AuthController.login);

  typedApp.post('/refresh', {
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '10 minutes',
      },
    },
    schema: {
      tags: ['Auth'],
      summary: 'Renovar access token',
      description: 'Recebe um refresh token valido e retorna um novo par de tokens. Rate limit: 10 req/10min.',
      body: refreshSchema,
    },
  }, AuthController.refresh);

  typedApp.post('/logout', {
    schema: {
      tags: ['Auth'],
      summary: 'Encerrar sessao',
      description: 'Revoga o refresh token, impedindo renovacao futura.',
      body: logoutSchema,
    },
  }, AuthController.logout);

  typedApp.get('/me', {
    schema: {
      tags: ['Auth'],
      summary: 'Obter dados do usuario atual',
      description: 'Retorna os dados do usuario autenticado via JWT.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.me);

  typedApp.put('/me', {
    config: {
      rateLimit: { max: 10, timeWindow: '1 hour' },
    },
    schema: {
      tags: ['Auth'],
      summary: 'Atualizar perfil do usuario',
      description: 'Atualiza o nome de exibicao do usuario autenticado.',
      body: updateMeSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.updateMe);

  typedApp.put('/password', {
    config: {
      rateLimit: { max: 5, timeWindow: '1 hour' },
    },
    schema: {
      tags: ['Auth'],
      summary: 'Alterar senha',
      description: 'Altera a senha do usuario autenticado. Exige a senha atual.',
      body: changePasswordSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.changePassword);

  typedApp.put('/me/plan', {
    config: {
      rateLimit: { max: 20, timeWindow: '1 hour' },
    },
    schema: {
      tags: ['Auth'],
      summary: 'Atualizar plano atual',
      description: 'Transicao temporaria enquanto billing-service ainda nao expõe o endpoint final de troca de plano.',
      body: updateCurrentPlanSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.updateCurrentPlan);

  typedApp.post('/avatar', {
    config: {
      rateLimit: { max: 10, timeWindow: '1 hour' },
    },
    schema: {
      tags: ['Auth'],
      summary: 'Upload de avatar',
      description: 'Faz upload de uma imagem de perfil (JPEG, PNG, GIF, WebP, max. 2 MB).',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.uploadAvatar);
}
