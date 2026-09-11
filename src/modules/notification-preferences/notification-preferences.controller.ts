import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  MissingPhoneNumberError,
  notificationPreferencesService,
} from './notification-preferences.service';
import { updateNotificationPreferencesSchema } from './notification-preferences.schema';

export class NotificationPreferencesController {
  static async getMine(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    return reply.send(await notificationPreferencesService.getOrDefault(userId));
  }

  static async updateMine(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const updates = updateNotificationPreferencesSchema.parse(request.body);

    try {
      const result = await notificationPreferencesService.upsert(userId, updates);
      return reply.send(result);
    } catch (error) {
      if (error instanceof MissingPhoneNumberError) {
        return reply.status(400).send({ message: error.message });
      }
      throw error;
    }
  }
}
