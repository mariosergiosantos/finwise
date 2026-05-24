import { redis } from './redis';

const STREAM_PLAN_UPDATED = 'billing.plan_updated';

export async function publishPlanUpdated(params: {
  userId: string;
  newPlanType: string;
  source?: string;
}): Promise<void> {
  try {
    await redis.xadd(
      STREAM_PLAN_UPDATED,
      '*',
      'userId', params.userId,
      'newPlanType', params.newPlanType,
      'publishedAt', new Date().toISOString(),
      'source', params.source ?? 'billing-service',
    );
  } catch (error) {
    console.error('[Events] Failed to publish billing.plan_updated', error);
  }
}
