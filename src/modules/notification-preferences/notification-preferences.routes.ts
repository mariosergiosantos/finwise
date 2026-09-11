import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { NotificationPreferencesController } from './notification-preferences.controller';
import { updateNotificationPreferencesSchema } from './notification-preferences.schema';

export async function notificationPreferencesRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/me/notification-preferences', {
    schema: {
      tags: ['Auth'],
      summary: 'Obter preferencias de notificacao',
      description: 'Retorna telefone e canais de notificacao (Email, SMS, WhatsApp) habilitados para o usuario autenticado.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, NotificationPreferencesController.getMine);

  typedApp.put('/me/notification-preferences', {
    config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
    schema: {
      tags: ['Auth'],
      summary: 'Atualizar preferencias de notificacao',
      description: 'Atualiza de forma parcial o telefone e os canais de notificacao habilitados. Push permanece indisponivel.',
      body: updateNotificationPreferencesSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, NotificationPreferencesController.updateMine);
}
