import { redis } from './redis';
import { createServiceLogger, getLogContext } from './logger-instance';

const STREAM_PLAN_UPDATED = 'billing.plan_updated';

export async function publishPlanUpdated(params: {
  userId: string;
  newPlanType: string;
  source?: string;
}): Promise<void> {
  const logContext = getLogContext();
  const eventFields = [
    'userId', params.userId,
    'newPlanType', params.newPlanType,
    'publishedAt', new Date().toISOString(),
    'source', params.source ?? 'billing-service',
    'correlationId', logContext.correlationId,
  ];

  if (logContext.userId) {
    eventFields.push('actorUserId', logContext.userId);
  }

  try {
    await redis.xadd(
      STREAM_PLAN_UPDATED,
      '*',
      ...eventFields,
    );
  } catch (error) {
    createServiceLogger('events').error({ err: error }, 'Failed to publish billing.plan_updated');
  }
}
