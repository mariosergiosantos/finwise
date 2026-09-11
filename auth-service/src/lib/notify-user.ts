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
 *
 * A busca do usuario e das preferencias e feita em separado: se
 * `notificationPreference.findUnique` lancar uma excecao de verdade (ex.
 * tabela ainda nao migrada, timeout de conexao) — nao apenas "nao encontrado",
 * que ja resolve para `null` — o erro e tratado como fail-open (equivalente a
 * preferencias desconhecidas, so EMAIL). A funcao inteira nunca propaga
 * excecao para quem a chama (ex. `registerUser`), pois notificacao e
 * best-effort e nao pode derrubar o fluxo de negocio principal.
 */
export async function notifyUser(userId: string, event: NotifyUserEvent): Promise<void> {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });

    if (!user) {
      console.warn(`[notifyUser] usuario ${userId} nao encontrado — notificacao ignorada.`);
      return;
    }

    const preferences = await prisma.notificationPreference.findUnique({ where: { userId } }).catch((err) => {
      console.warn(
        `[notifyUser] falha ao buscar preferencias de notificacao de ${userId} — usando fail-open (apenas EMAIL):`,
        err instanceof Error ? err.message : String(err),
      );
      return null;
    });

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

    const results = await Promise.allSettled(dispatches);
    results.forEach((result) => {
      if (result.status === 'rejected') {
        console.warn(`[notifyUser] falha ao notificar usuario ${userId} em um dos canais:`, result.reason);
      }
    });
  } catch (err) {
    console.warn(
      `[notifyUser] falha inesperada ao notificar usuario ${userId} — fluxo principal segue:`,
      err instanceof Error ? err.message : String(err),
    );
  }
}
