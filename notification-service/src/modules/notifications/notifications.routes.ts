import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { createNotificationController, getNotificationController } from './notifications.controller';
import { createNotificationBodySchema, notificationParamsSchema } from './notifications.schema';
import { NOTIFICATION_SENDERS } from './notification-senders';

// GET /:id nao tem chamador HTTP conhecido (so testes) — restrito aos mesmos emissores de
// POST, ja que quem enfileira a notificacao e quem consultaria o status dela.

export async function notificationRoutes(app: FastifyInstance) {
  app.post(
    '/notifications',
    {
      preHandler: [verifyServiceToken, requireInternalIssuer(NOTIFICATION_SENDERS)],
      schema: {
        tags: ['InternalNotifications'],
        summary: 'Queue a notification for asynchronous delivery',
        body: createNotificationBodySchema,
        response: {
          202: z.object({
            notificationId: z.string().uuid(),
            status: z.string(),
          }),
        },
      },
    },
    createNotificationController,
  );

  app.get(
    '/notifications/:id',
    {
      preHandler: [verifyServiceToken, requireInternalIssuer(NOTIFICATION_SENDERS)],
      schema: {
        tags: ['InternalNotifications'],
        summary: 'Get notification delivery status',
        params: notificationParamsSchema,
      },
    },
    getNotificationController,
  );
}
