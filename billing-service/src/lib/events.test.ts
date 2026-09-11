jest.mock('./redis', () => ({
  redis: {
    xadd: jest.fn(),
  },
}));

import { redis } from './redis';
import { publishPlanUpdated } from './events';
import { runWithLogContext } from './logger-instance';

describe('publishPlanUpdated', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('publishes plan updates with correlation and actor context', async () => {
    await runWithLogContext(
      {
        correlationId: 'correlation-event',
        userId: 'actor-user',
      },
      async () => {
        await publishPlanUpdated({
          userId: 'affected-user',
          newPlanType: 'PRO',
        });
      },
    );

    const args = (redis.xadd as jest.Mock).mock.calls[0];
    expect(args.slice(0, 2)).toEqual(['billing.plan_updated', '*']);
    expect(args).toEqual(expect.arrayContaining([
      'userId',
      'affected-user',
      'newPlanType',
      'PRO',
      'source',
      'billing-service',
      'correlationId',
      'correlation-event',
      'actorUserId',
      'actor-user',
    ]));
  });

  it('does not throw when Redis publishing fails', async () => {
    (redis.xadd as jest.Mock).mockRejectedValueOnce(new Error('redis unavailable'));

    await expect(publishPlanUpdated({
      userId: 'affected-user',
      newPlanType: 'FREE',
      source: 'test',
    })).resolves.toBeUndefined();
  });
});
