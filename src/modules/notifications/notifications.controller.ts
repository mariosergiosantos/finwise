import type { FastifyReply, FastifyRequest } from 'fastify';
import { createNotificationBodySchema, notificationParamsSchema } from './notifications.schema';
import { notificationService } from './notifications.service';

export async function createNotificationController(request: FastifyRequest, reply: FastifyReply) {
  const body = createNotificationBodySchema.parse(request.body);
  const notification = await notificationService.createNotification(body);

  return reply.status(202).send({
    notificationId: notification.id,
    status: notification.status,
  });
}

export async function getNotificationController(request: FastifyRequest, reply: FastifyReply) {
  const { id } = notificationParamsSchema.parse(request.params);
  const notification = await notificationService.getNotification(id);

  if (!notification) {
    return reply.status(404).send({ message: 'Notification not found.' });
  }

  return reply.send(notification);
}
