import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { InternalUsersController } from './internal-users.controller';
import {
  internalUserByEmailQuerySchema,
  internalUserParamsSchema,
  internalUsersBatchBodySchema,
} from './internal-users.schema';

export async function internalUsersRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/by-email', {
    schema: {
      tags: ['Internal'],
      summary: 'Obter snapshot interno do usuario por e-mail',
      description: 'Endpoint interno protegido por X-Service-Token para lookup de usuário por e-mail.',
      querystring: internalUserByEmailQuerySchema,
    },
    preHandler: [verifyServiceToken],
  }, InternalUsersController.getByEmail);

  typedApp.post('/batch', {
    schema: {
      tags: ['Internal'],
      summary: 'Obter snapshots publicos de varios usuarios',
      description: 'Endpoint interno protegido por X-Service-Token. Retorna id, e-mail e nome de exibicao de ate 10 usuarios ativos (ex.: rotular membros de grupo familiar).',
      body: internalUsersBatchBodySchema,
    },
    preHandler: [verifyServiceToken],
  }, InternalUsersController.getBatch);

  typedApp.get('/:id', {
    schema: {
      tags: ['Internal'],
      summary: 'Obter snapshot interno do usuario',
      description: 'Endpoint interno protegido por X-Service-Token para verificacao de conta excluida.',
      params: internalUserParamsSchema,
    },
    preHandler: [verifyServiceToken],
  }, InternalUsersController.getById);

  typedApp.get('/:id/consent', {
    schema: {
      tags: ['Internal'],
      summary: 'Obter consentimentos internos do usuario',
      description: 'Endpoint interno protegido por X-Service-Token para servicos que dependem de consentimento.',
      params: internalUserParamsSchema,
    },
    preHandler: [verifyServiceToken],
  }, InternalUsersController.getConsent);

  typedApp.get('/:id/notification-preferences', {
    schema: {
      tags: ['Internal'],
      summary: 'Obter preferencias de notificacao internas do usuario',
      description: 'Endpoint interno protegido por X-Service-Token para servicos que disparam notificacoes.',
      params: internalUserParamsSchema,
    },
    preHandler: [verifyServiceToken],
  }, InternalUsersController.getNotificationPreferences);
}
