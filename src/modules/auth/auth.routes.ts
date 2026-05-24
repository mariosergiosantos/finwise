import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AuthController, registerSchema, loginSchema, refreshSchema, logoutSchema, updateMeSchema, changePasswordSchema, updateCurrentPlanSchema } from './auth.controller';
import { ZodTypeProvider } from 'fastify-type-provider-zod';

export async function authRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post('/register', {
    config: {
      rateLimit: {
        max: 3,
        timeWindow: '1 hour'
      }
    },
    schema: {
      tags: ['Auth'],
      summary: 'Registrar novo usuário',
      description: 'Cria um novo usuário com email e senha. Rate limit: 3 req/hora.',
      body: registerSchema
    }
  }, AuthController.register);

  typedApp.post('/login', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '10 minutes'
      }
    },
    schema: {
      tags: ['Auth'],
      summary: 'Autenticar usuário',
      description: 'Realiza login e retorna um JWT + refresh token. Rate limit: 5 req/10min.',
      body: loginSchema
    }
  }, AuthController.login);

  typedApp.post('/refresh', {
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '10 minutes'
      }
    },
    schema: {
      tags: ['Auth'],
      summary: 'Renovar access token',
      description: 'Recebe um refresh token válido e retorna um novo par de tokens (rotação). Rate limit: 10 req/10min.',
      body: refreshSchema
    }
  }, AuthController.refresh);

  typedApp.post('/logout', {
    schema: {
      tags: ['Auth'],
      summary: 'Encerrar sessão',
      description: 'Revoga o refresh token, impedindo renovação futura.',
      body: logoutSchema
    }
  }, AuthController.logout);

  typedApp.get('/me', {
    schema: {
      tags: ['Auth'],
      summary: 'Obter dados do usuário atual',
      description: 'Retorna os dados do usuário autenticado via JWT.',
    },
    preHandler: [app.authenticate]
  }, AuthController.me);

  typedApp.put('/me', {
    config: {
      rateLimit: { max: 10, timeWindow: '1 hour' }
    },
    schema: {
      tags: ['Auth'],
      summary: 'Atualizar perfil do usuário',
      description: 'Atualiza o nome de exibição do usuário autenticado.',
      body: updateMeSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate]
  }, AuthController.updateMe);

  typedApp.put('/password', {
    config: {
      rateLimit: { max: 5, timeWindow: '1 hour' }
    },
    schema: {
      tags: ['Auth'],
      summary: 'Alterar senha',
      description: 'Altera a senha do usuário autenticado. Exige a senha atual. Rate limit: 5 req/hora.',
      body: changePasswordSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate]
  }, AuthController.changePassword);

  typedApp.put('/me/plan', {
    config: {
      rateLimit: { max: 20, timeWindow: '1 hour' }
    },
    schema: {
      tags: ['Auth'],
      summary: 'Atualizar plano atual',
      description: 'Altera o plano atual do usuário autenticado e persiste a assinatura no banco.',
      body: updateCurrentPlanSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate]
  }, AuthController.updateCurrentPlan);

  typedApp.post('/avatar', {
    config: {
      rateLimit: { max: 10, timeWindow: '1 hour' }
    },
    schema: {
      tags: ['Auth'],
      summary: 'Upload de avatar',
      description: 'Faz upload de uma imagem de perfil (JPEG, PNG, GIF, WebP, máx. 2 MB). Rate limit: 10 req/hora.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate]
  }, AuthController.uploadAvatar);
}
