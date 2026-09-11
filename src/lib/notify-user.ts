import { prisma } from './prisma';
import { notificationServiceClient } from './notification-service.client';

export type NotifyUserEvent = {
  templateKey: string;
  templateData: Record<string, unknown>;
  subject: string;
  fallbackBody: string;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
};

/**
 * Dispara uma notificacao para um usuario nos canais que ele habilitou.
 *
 * Diferente de billing/core-finance (que consultarao as preferencias via HTTP
 * no endpoint interno de notification-preferences), aqui a busca e local via
 * Prisma, pois o auth-service e o dono desses dados.
 *
 * EMAIL e enviado por padrao, a menos que `emailEnabled === false`. SMS e
 * WHATSAPP so sao enviados se a respectiva flag estiver habilitada E houver
 * um `phoneNumber` cadastrado. Cada canal recebe um `idempotencyKey` proprio
 * (sufixado por `:${channel}`), pois essa chave e unica no notification-service
 * e os canais nao podem competir pela mesma chave. Falha em um canal nao
 * impede o disparo dos demais.
 */
export async function notifyUser(userId: string, event: NotifyUserEvent): Promise<void> {
  const [user, preferences] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { email: true } }),
    prisma.notificationPreference.findUnique({ where: { userId } }),
  ]);

  if (!user) {
    return;
  }

  const emailEnabled = preferences?.emailEnabled ?? true;
  const smsEnabled = preferences?.smsEnabled ?? false;
  const whatsappEnabled = preferences?.whatsappEnabled ?? false;
  const phoneNumber = preferences?.phoneNumber ?? null;

  const dispatches: Array<Promise<void>> = [];

  if (emailEnabled) {
    dispatches.push(
      notificationServiceClient.sendNotification({
        channel: 'EMAIL',
        recipient: user.email,
        templateKey: event.templateKey,
        templateData: event.templateData,
        subject: event.subject,
        fallbackBody: event.fallbackBody,
        idempotencyKey: `${event.idempotencyKey}:EMAIL`,
        metadata: event.metadata,
      }),
    );
  }

  if (smsEnabled && phoneNumber) {
    dispatches.push(
      notificationServiceClient.sendNotification({
        channel: 'SMS',
        recipient: phoneNumber,
        templateKey: event.templateKey,
        templateData: event.templateData,
        subject: event.subject,
        fallbackBody: event.fallbackBody,
        idempotencyKey: `${event.idempotencyKey}:SMS`,
        metadata: event.metadata,
      }),
    );
  }

  if (whatsappEnabled && phoneNumber) {
    dispatches.push(
      notificationServiceClient.sendNotification({
        channel: 'WHATSAPP',
        recipient: phoneNumber,
        templateKey: event.templateKey,
        templateData: event.templateData,
        subject: event.subject,
        fallbackBody: event.fallbackBody,
        idempotencyKey: `${event.idempotencyKey}:WHATSAPP`,
        metadata: event.metadata,
      }),
    );
  }

  await Promise.allSettled(dispatches);
}
