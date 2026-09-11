import { getInternalUserById, getInternalNotificationPreferences } from './auth-service.client';
import { notificationServiceClient, resolveEnabledChannels, type NotificationChannel } from './notification-service.client';

export type NotifyUserEvent = {
  templateKey: string;
  templateData: Record<string, unknown>;
  subject: string;
  fallbackBody: string;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
};

/**
 * Busca o usuario e suas preferencias de notificacao, decide quais canais disparar
 * (Email sempre a menos que desabilitado; SMS/WhatsApp so quando habilitados e ha
 * telefone) e envia uma notificacao por canal habilitado. Falha de um canal nao afeta
 * os outros (Promise.allSettled) e nenhum erro e propagado para o fluxo de negocio
 * principal — mesmo padrao de resiliencia ja usado pelo envio de e-mail hoje.
 */
export async function notifyUser(userId: string, event: NotifyUserEvent): Promise<void> {
  try {
    const user = await getInternalUserById(userId);

    if (!user) {
      console.warn(`[notifyUser] usuario ${userId} nao encontrado no auth-service — notificacao ignorada.`);
      return;
    }

    const prefs = await getInternalNotificationPreferences(userId).catch((err) => {
      console.warn(
        `[notifyUser] falha ao buscar preferencias de notificacao de ${userId} — usando fail-open (apenas EMAIL):`,
        err instanceof Error ? err.message : String(err),
      );
      return null;
    });

    const channels = resolveEnabledChannels(prefs);

    const results = await Promise.allSettled(
      channels.map((channel) => {
        const recipient = resolveRecipient(channel, user.email, prefs?.phoneNumber ?? null);

        if (!recipient) {
          console.warn(`[notifyUser] canal ${channel} sem destinatario valido para usuario ${userId} — pulando.`);
          return Promise.resolve();
        }

        return notificationServiceClient.sendToChannel({
          channel,
          recipient,
          templateKey: event.templateKey,
          templateData: event.templateData,
          subject: event.subject,
          fallbackBody: event.fallbackBody,
          idempotencyKey: `${event.idempotencyKey}:${channel}`,
          metadata: event.metadata,
        });
      }),
    );

    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        console.warn(`[notifyUser] falha ao notificar usuario ${userId} no canal ${channels[index]}:`, result.reason);
      }
    });
  } catch (err) {
    console.warn(
      `[notifyUser] falha inesperada ao notificar usuario ${userId} — fluxo principal segue:`,
      err instanceof Error ? err.message : String(err),
    );
  }
}

function resolveRecipient(
  channel: NotificationChannel,
  email: string,
  phoneNumber: string | null,
): string | null {
  if (channel === 'EMAIL') return email;
  if (channel === 'SMS' || channel === 'WHATSAPP') return phoneNumber;
  return null;
}
