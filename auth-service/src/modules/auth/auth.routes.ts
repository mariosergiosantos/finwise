import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AuthController } from './auth.controller';
import {
  changePasswordSchema,
  confirmEmailSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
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

  typedApp.post('/forgot-password', {
    config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
    schema: {
      tags: ['Auth'],
      summary: 'Solicitar codigo de recuperacao de senha',
      description: 'Envia por e-mail um codigo de 6 digitos valido por 30 min. Responde 202 exista ou nao a conta. '
        + 'Limites por e-mail: 1 envio a cada 60 s e 5 por hora (429 com Retry-After). Rate limit por IP: 10 req/hora.',
      body: forgotPasswordSchema,
    },
  }, AuthController.forgotPassword);

  typedApp.post('/reset-password', {
    config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
    schema: {
      tags: ['Auth'],
      summary: 'Redefinir senha com o codigo de recuperacao',
      description: 'Valida o codigo (uso unico, ate 5 tentativas), troca a senha, encerra as sessoes e envia aviso por e-mail.',
      body: resetPasswordSchema,
    },
  }, AuthController.resetPassword);

  typedApp.post('/email-verification/send', {
    config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
    schema: {
      tags: ['Auth'],
      summary: 'Enviar codigo de confirmacao de e-mail',
      description: 'Envia por e-mail um codigo de 6 digitos valido por 30 min. Limites por conta: 1 envio a cada 60 s e 5 por hora '
        + '(429 com Retry-After). Responde 200 se o e-mail ja estiver confirmado.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.sendEmailVerification);

  typedApp.post('/email-verification/confirm', {
    config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
    schema: {
      tags: ['Auth'],
      summary: 'Confirmar o e-mail com o codigo recebido',
      description: 'Valida o codigo (uso unico, ate 5 tentativas) e marca o e-mail como confirmado.',
      body: confirmEmailSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.confirmEmailVerification);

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
