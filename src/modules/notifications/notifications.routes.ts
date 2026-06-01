import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { createNotificationController, getNotificationController } from './notifications.controller';
import { createNotificationBodySchema, notificationParamsSchema } from './notifications.schema';

export async function notificationRoutes(app: FastifyInstance) {
  app.post(
    '/notifications',
    {
      preHandler: verifyServiceToken,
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
      preHandler: verifyServiceToken,
      schema: {
        tags: ['InternalNotifications'],
        summary: 'Get notification delivery status',
        params: notificationParamsSchema,
      },
    },
    getNotificationController,
  );
}
