// O worker usa um client Redis dedicado (`new Redis(...)`, ver billing-events.worker.ts),
// não o singleton de '../lib/redis' — por isso mockamos o módulo 'ioredis' diretamente.
const mockRedis = {
  xgroup: jest.fn(),
  xreadgroup: jest.fn(),
  xack: jest.fn(),
};

jest.mock('ioredis', () => jest.fn().mockImplementation(() => mockRedis));

jest.mock('../lib/billing-service.client', () => ({
  billingFeatureGateClient: {
    invalidateCache: jest.fn(),
  },
}));

jest.mock('../lib/logger-instance', () => {
  const actual = jest.requireActual('../lib/logger-instance');
  return {
    ...actual,
    createServiceLogger: jest.fn(() => ({
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    })),
  };
});

import { getLogContext } from '../lib/logger-instance';
import { billingFeatureGateClient } from '../lib/billing-service.client';
import { processBillingEvent } from './billing-events.worker';

const redis = mockRedis;

describe('processBillingEvent', () => {
  beforeEach(() => jest.resetAllMocks());

  it('invalida o cache do userId quando mensagem é válida', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);
    (billingFeatureGateClient.invalidateCache as jest.Mock).mockResolvedValue(undefined);

    await processBillingEvent('msg-1', ['userId', 'user-abc', 'newPlanType', 'PRO', 'publishedAt', '2026-05-24T00:00:00Z']);

    expect(billingFeatureGateClient.invalidateCache).toHaveBeenCalledWith('user-abc');
    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'core-finance-billing-events', 'msg-1');
  });

  it('faz xack mesmo quando invalidateCache lança erro', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);
    (billingFeatureGateClient.invalidateCache as jest.Mock).mockRejectedValue(new Error('Redis down'));

    await processBillingEvent('msg-2', ['userId', 'user-xyz', 'newPlanType', 'FREE']);

    expect(billingFeatureGateClient.invalidateCache).toHaveBeenCalledWith('user-xyz');
    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'core-finance-billing-events', 'msg-2');
  });

  it('executa o processamento dentro do contexto recebido da mensagem', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);
    (billingFeatureGateClient.invalidateCache as jest.Mock).mockImplementation(async () => {
      expect(getLogContext()).toEqual(expect.objectContaining({
        correlationId: 'cid-worker',
        userId: 'user-abc',
        operation: 'billing.plan_updated',
      }));
    });

    await processBillingEvent('msg-ctx', ['userId', 'user-abc', 'correlationId', 'cid-worker']);

    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'core-finance-billing-events', 'msg-ctx');
  });

  it('faz xack e pula quando userId ausente na mensagem', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);

    await processBillingEvent('msg-3', ['newPlanType', 'PRO']);

    expect(billingFeatureGateClient.invalidateCache).not.toHaveBeenCalled();
    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'core-finance-billing-events', 'msg-3');
  });
});
