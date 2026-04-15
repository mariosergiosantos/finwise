import { FastifyInstance } from 'fastify';
import { AuthController, registerSchema, loginSchema } from './auth.controller';
import { ZodTypeProvider } from 'fastify-type-provider-zod';

export async function authRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post('/register', {
    schema: {
      body: registerSchema
    }
  }, AuthController.register);

  typedApp.post('/login', {
    schema: {
      body: loginSchema
    }
  }, AuthController.login);
}
