// O worker usa um client Redis dedicado (`new Redis(...)`, ver categorization.worker.ts),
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

jest.mock('../lib/billing-service.client', () => ({
  billingFeatureGateClient: {
    hasFeatureAccess: jest.fn(),
  },
}));

jest.mock('../modules/categorization/categorization.service', () => ({
  categorizationService: {
    categorizeTransactionsBatch: jest.fn(),
  },
}));

import { getInternalUserConsent } from '../lib/auth-service.client';
import { billingFeatureGateClient } from '../lib/billing-service.client';
import { categorizationService } from '../modules/categorization/categorization.service';
import { processCategorizationMessage } from './categorization.worker';

const redis = mockRedis;

describe('processCategorizationMessage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (redis.xadd as jest.Mock).mockResolvedValue('result-id');
    (redis.xack as jest.Mock).mockResolvedValue(1);
    (getInternalUserConsent as jest.Mock).mockResolvedValue({ aiProcessing: true });
    (billingFeatureGateClient.hasFeatureAccess as jest.Mock).mockResolvedValue(true);
  });

  it('processes a valid message and publishes the original correlation id', async () => {
    (categorizationService.categorizeTransactionsBatch as jest.Mock).mockResolvedValue([
      { transactionId: 'tx-1', categoryId: 'cat-1', confidence: 0.9 },
    ]);

    await processCategorizationMessage('message-1', [
      'requestId', 'request-1',
      'userId', 'user-1',
      'transactions', JSON.stringify([{ id: 'tx-1', description: 'Market', amount: 10 }]),
      'categories', JSON.stringify([{ id: 'cat-1', name: 'Food' }]),
      'correlationId', 'correlation-worker',
    ]);

    expect(categorizationService.categorizeTransactionsBatch).toHaveBeenCalledWith(
      [{ id: 'tx-1', description: 'Market', amount: 10 }],
      'user-1',
      [{ id: 'cat-1', name: 'Food' }],
    );
    expect(redis.xadd).toHaveBeenCalledWith(
      'ai.categorization_results',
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
      'correlation-worker',
    );
    expect(redis.xack).toHaveBeenCalledWith('ai.categorization_requests', 'ai-service-categorization', 'message-1');
  });

  it('acks malformed messages without processing', async () => {
    await processCategorizationMessage('message-2', ['requestId', 'request-2']);

    expect(categorizationService.categorizeTransactionsBatch).not.toHaveBeenCalled();
    expect(redis.xack).toHaveBeenCalledWith('ai.categorization_requests', 'ai-service-categorization', 'message-2');
  });

  it('publishes a denial result when the user has not consented', async () => {
    (getInternalUserConsent as jest.Mock).mockResolvedValue({ aiProcessing: false });

    await processCategorizationMessage('message-3', [
      'requestId', 'request-3',
      'userId', 'user-1',
      'transactions', '[]',
      'categories', '[]',
      'correlationId', 'correlation-denied',
    ]);

    expect(redis.xadd).toHaveBeenCalledWith(
      'ai.categorization_results',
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
    expect(redis.xack).toHaveBeenCalledWith('ai.categorization_requests', 'ai-service-categorization', 'message-3');
  });

  it('publishes an error and acks when auth service is unavailable', async () => {
    (getInternalUserConsent as jest.Mock).mockRejectedValue(new Error('Auth service down'));

    await processCategorizationMessage('message-4', [
      'requestId', 'request-4',
      'userId', 'user-1',
      'transactions', '[]',
      'categories', '[]',
      'correlationId', 'correlation-auth-down',
    ]);

    expect(categorizationService.categorizeTransactionsBatch).not.toHaveBeenCalled();
    expect(redis.xadd).toHaveBeenCalledWith(
      'ai.categorization_results',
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
    expect(redis.xack).toHaveBeenCalledWith('ai.categorization_requests', 'ai-service-categorization', 'message-4');
  });
});
