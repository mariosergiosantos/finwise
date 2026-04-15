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
      body: loginSchema
    }
  }, AuthController.login);
}
