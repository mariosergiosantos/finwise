/**
 * Le os pedidos de notificacao que o servico publicou no Redis Stream
 * `notifications.requests` (consumido pelo notification-service). Substitui a antiga
 * inspecao de POST /internal/notifications no WireMock. O stream e limpo a cada teste
 * pelo `flushdb` de `resetIntegrationDatabase`.
 */
const NOTIFICATION_REQUEST_STREAM = 'notifications.requests';

export type QueuedNotificationRequest = {
  channel: string;
  recipient: string;
  subject?: string;
  body: string;
  templateKey: string;
  templateData: Record<string, unknown>;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
};

export async function findNotificationRequests(): Promise<QueuedNotificationRequest[]> {
  // import dinamico: o runtime de integracao faz jest.resetModules() antes de subir o app,
  // e este helper precisa da mesma instancia de redis que o app usa.
  const { redis } = await import('../../../lib/redis');
  const entries = await redis.xrange(NOTIFICATION_REQUEST_STREAM, '-', '+');

  return entries.map(([, fields]) => JSON.parse(fields[fields.indexOf('payload') + 1]));
}
