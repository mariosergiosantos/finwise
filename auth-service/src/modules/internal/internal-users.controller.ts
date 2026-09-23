import type { FastifyReply, FastifyRequest } from 'fastify';
import { authService } from '../auth/auth.service';
import { notificationPreferencesService } from '../notification-preferences/notification-preferences.service';
import { privacyService } from '../privacy/privacy.service';
import {
  internalUserByEmailQuerySchema,
  internalUserParamsSchema,
  internalUsersBatchBodySchema,
} from './internal-users.schema';

export class InternalUsersController {
  static async getById(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply,
  ) {
    const { id } = internalUserParamsSchema.parse(request.params);
    const user = await authService.getInternalUserById(id);

    if (!user) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    return reply.send(user);
  }

  static async getBatch(
    request: FastifyRequest<{ Body: { ids: string[] } }>,
    reply: FastifyReply,
  ) {
    const { ids } = internalUsersBatchBodySchema.parse(request.body);
    const users = await authService.getInternalUsersByIds([...new Set(ids)]);
    return reply.send({ users });
  }

  static async getByEmail(
    request: FastifyRequest<{ Querystring: { email: string } }>,
    reply: FastifyReply,
  ) {
    const { email } = internalUserByEmailQuerySchema.parse(request.query);
    const user = await authService.getInternalUserByEmail(email);

    if (!user || user.deletedAt) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    return reply.send(user);
  }

  static async getConsent(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply,
  ) {
    const { id } = internalUserParamsSchema.parse(request.params);
    const user = await authService.getInternalUserById(id);

    if (!user) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    const consents = await privacyService.getConsentSnapshot(id);
    return reply.send({ userId: id, consents });
  }

  static async getNotificationPreferences(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply,
  ) {
    const { id } = internalUserParamsSchema.parse(request.params);
    const user = await authService.getInternalUserById(id);

    if (!user) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    const notificationPreferences = await notificationPreferencesService.getOrDefault(id);
    return reply.send({ userId: id, notificationPreferences });
  }
}
