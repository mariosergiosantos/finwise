import { redis } from './redis';

const STREAM_PLAN_UPDATED = 'billing.plan_updated';

/**
 * Publica evento de mudança de plano no Redis Stream billing.plan_updated.
 * Consumido por auth-service e core-finance-service para invalidade caches.
 */
export async function publishPlanUpdated(params: {
  userId: string;
  newPlanType: string;
  changedByAdminId: string;
  reason?: string;
}): Promise<void> {
  try {
    await redis.xadd(
      STREAM_PLAN_UPDATED,
      '*',
      'userId', params.userId,
      'newPlanType', params.newPlanType,
      'changedByAdminId', params.changedByAdminId,
      'reason', params.reason ?? '',
      'publishedAt', new Date().toISOString(),
      'source', 'admin-service',
    );
  } catch (err) {
    // Log mas não bloqueia a operação principal — o cache no consumidor
    // tem TTL e se invalidará naturalmente em até 5 minutos.
    console.error('[Events] Falha ao publicar billing.plan_updated:', err);
  }
}
