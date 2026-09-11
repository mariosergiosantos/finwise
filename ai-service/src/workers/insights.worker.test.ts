// O worker usa um client Redis dedicado (`new Redis(...)`, ver insights.worker.ts),
// não o singleton de '../lib/redis' — por isso mockamos o módulo 'ioredis' diretamente.
const mockRedis = {
  xack: jest.fn(),
  xadd: jest.fn(),
  xgroup: jest.fn().mockResolvedValue('OK'),
};

jest.mock('ioredis', () => jest.fn().mockImplementation(() => mockRedis));

jest.mock('../lib/auth-service.client', () => ({
  getInternalUserConsent: jest.fn(),
}));

jest.mock('../modules/insights/insights.service', () => ({
  insightsService: {
    generateInsight: jest.fn(),
  },
}));

import { getInternalUserConsent } from '../lib/auth-service.client';
import { insightsService } from '../modules/insights/insights.service';
import { processInsightMessage } from './insights.worker';

const redis = mockRedis;

describe('processInsightMessage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (redis.xadd as jest.Mock).mockResolvedValue('result-id');
    (redis.xack as jest.Mock).mockResolvedValue(1);
    (getInternalUserConsent as jest.Mock).mockResolvedValue({ aiProcessing: true });
  });

  it('processes a valid message and publishes the original correlation id', async () => {
    (insightsService.generateInsight as jest.Mock).mockResolvedValue({
      id: 'insight-1',
      payload: { title: 'Budget alert' },
    });

    await processInsightMessage('message-1', [
      'requestId', 'request-1',
      'userId', 'user-1',
      'type', 'budget_alert',
      'context', JSON.stringify({ budget: 'food' }),
      'correlationId', 'correlation-insight',
    ]);

    expect(insightsService.generateInsight).toHaveBeenCalledWith({
      userId: 'user-1',
      type: 'budget_alert',
      context: { budget: 'food' },
    });
    expect(redis.xadd).toHaveBeenCalledWith(
      'ai.insights_results',
      '*',
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      'correlationId',
      'correlation-insight',
      'insightId',
      'insight-1',
      'payload',
      JSON.stringify({ title: 'Budget alert' }),
    );
    expect(redis.xack).toHaveBeenCalledWith('ai.insights_requests', 'ai-service-insights', 'message-1');
  });

  it('acks malformed messages without processing', async () => {
    await processInsightMessage('message-2', ['requestId', 'request-2']);

    expect(insightsService.generateInsight).not.toHaveBeenCalled();
    expect(redis.xack).toHaveBeenCalledWith('ai.insights_requests', 'ai-service-insights', 'message-2');
  });

  it('publishes a denial result when the user has not consented', async () => {
    (getInternalUserConsent as jest.Mock).mockResolvedValue({ aiProcessing: false });

    await processInsightMessage('message-3', [
      'requestId', 'request-3',
      'userId', 'user-1',
      'type', 'budget_alert',
      'context', '{}',
      'correlationId', 'correlation-denied',
    ]);

    expect(redis.xadd).toHaveBeenCalledWith(
      'ai.insights_results',
      '*',
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      'correlationId',
      'correlation-denied',
      'error',
      'User has not consented to AI processing.',
    );
    expect(redis.xack).toHaveBeenCalledWith('ai.insights_requests', 'ai-service-insights', 'message-3');
  });

  it('publishes an error and acks when auth service is unavailable', async () => {
    (getInternalUserConsent as jest.Mock).mockRejectedValue(new Error('Auth service down'));

    await processInsightMessage('message-4', [
      'requestId', 'request-4',
      'userId', 'user-1',
      'type', 'budget_alert',
      'context', '{}',
      'correlationId', 'correlation-auth-down',
    ]);

    expect(insightsService.generateInsight).not.toHaveBeenCalled();
    expect(redis.xadd).toHaveBeenCalledWith(
      'ai.insights_results',
      '*',
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      'correlationId',
      'correlation-auth-down',
      'error',
      'Não foi possível verificar o consentimento. Tente novamente.',
    );
    expect(redis.xack).toHaveBeenCalledWith('ai.insights_requests', 'ai-service-insights', 'message-4');
  });
});
