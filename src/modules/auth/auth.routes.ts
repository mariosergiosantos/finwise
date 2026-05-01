import { FastifyInstance } from 'fastify';
import { AuthController, registerSchema, loginSchema } from './auth.controller';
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
      description: 'Realiza login e retorna um JWT válido. Rate limit: 5 req/10min.',
      body: loginSchema
    }
  }, AuthController.login);

  typedApp.get('/me', {
    schema: {
      tags: ['Auth'],
      summary: 'Obter dados do usuário atual',
      description: 'Retorna os dados do usuário autenticado via JWT.',
    },
    preHandler: [app.authenticate]
  }, AuthController.me);
}
