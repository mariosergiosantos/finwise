import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AuthController, registerSchema, loginSchema, refreshSchema, logoutSchema } from './auth.controller';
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
}
