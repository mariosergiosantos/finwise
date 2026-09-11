import { checkFeature } from './check-feature';
import { FEATURE_KEYS } from '../lib/feature-keys';
import { createMockRequest, createMockReply } from '../test/mocks/fastify.mock';
import type { FeatureGate } from '../lib/feature-gate.interface';

jest.mock('../modules/billing/billing.service', () => ({
  subscriptionService: {
    hasFeatureAccess: jest.fn(),
  },
}));

import { subscriptionService } from '../modules/billing/billing.service';

const mockHasFeatureAccess = subscriptionService.hasFeatureAccess as jest.Mock;

describe('checkFeature middleware', () => {
  let req: any;
  let rep: any;

  beforeEach(() => {
    jest.clearAllMocks();
    req = createMockRequest({ user: { sub: 'user-uuid', token: 'tok' } });
    rep = createMockReply();
  });

  describe('quando hasFeatureAccess retorna true', () => {
    it('não chama reply.status nem reply.send para ai_categorization', async () => {
      mockHasFeatureAccess.mockResolvedValue(true);

      const handler = checkFeature(FEATURE_KEYS.AI_CATEGORIZATION);
      await handler(req, rep);

      expect(rep.status).not.toHaveBeenCalled();
      expect(rep.send).not.toHaveBeenCalled();
    });

    it('não chama reply.status nem reply.send para invoice_parsing', async () => {
      mockHasFeatureAccess.mockResolvedValue(true);

      const handler = checkFeature(FEATURE_KEYS.INVOICE_PARSING);
      await handler(req, rep);

      expect(rep.status).not.toHaveBeenCalled();
      expect(rep.send).not.toHaveBeenCalled();
    });
  });

  describe('quando hasFeatureAccess retorna false', () => {
    it('chama reply.status(402).send com payload correto para ai_categorization', async () => {
      mockHasFeatureAccess.mockResolvedValue(false);

      const handler = checkFeature(FEATURE_KEYS.AI_CATEGORIZATION);
      await handler(req, rep);

      expect(rep.status).toHaveBeenCalledWith(402);
      expect(rep.send).toHaveBeenCalledWith({
        message: 'Esta funcionalidade requer um plano superior.',
        featureKey: FEATURE_KEYS.AI_CATEGORIZATION,
        upgradeHint:
          'Veja os planos disponíveis em GET /plans ou ative o trial em POST /subscriptions/trial.',
      });
    });

    it('chama reply.status(402).send com payload correto para invoice_parsing', async () => {
      mockHasFeatureAccess.mockResolvedValue(false);

      const handler = checkFeature(FEATURE_KEYS.INVOICE_PARSING);
      await handler(req, rep);

      expect(rep.status).toHaveBeenCalledWith(402);
      expect(rep.send).toHaveBeenCalledWith({
        message: 'Esta funcionalidade requer um plano superior.',
        featureKey: FEATURE_KEYS.INVOICE_PARSING,
        upgradeHint:
          'Veja os planos disponíveis em GET /plans ou ative o trial em POST /subscriptions/trial.',
      });
    });
  });

  describe('uso correto do userId', () => {
    it('passa request.user.sub para hasFeatureAccess', async () => {
      mockHasFeatureAccess.mockResolvedValue(true);
      req.user = { sub: 'specific-user-id', token: 'tok' };

      const handler = checkFeature(FEATURE_KEYS.ADVANCED_ANALYTICS);
      await handler(req, rep);

      expect(mockHasFeatureAccess).toHaveBeenCalledWith(
        'specific-user-id',
        FEATURE_KEYS.ADVANCED_ANALYTICS,
      );
    });

    it('passa a featureKey correta para hasFeatureAccess', async () => {
      mockHasFeatureAccess.mockResolvedValue(true);

      await checkFeature(FEATURE_KEYS.AI_CATEGORIZATION)(req, rep);
      expect(mockHasFeatureAccess).toHaveBeenCalledWith('user-uuid', FEATURE_KEYS.AI_CATEGORIZATION);

      jest.clearAllMocks();
      mockHasFeatureAccess.mockResolvedValue(true);

      await checkFeature(FEATURE_KEYS.INVOICE_PARSING)(req, rep);
      expect(mockHasFeatureAccess).toHaveBeenCalledWith('user-uuid', FEATURE_KEYS.INVOICE_PARSING);
    });
  });

  describe('injeção de FeatureGate customizado', () => {
    it('usa o gate injetado em vez do default quando fornecido', async () => {
      const customGate: FeatureGate = {
        hasFeatureAccess: jest.fn().mockResolvedValue(false),
      };

      const handler = checkFeature(FEATURE_KEYS.ADVANCED_ANALYTICS, customGate);
      await handler(req, rep);

      expect(customGate.hasFeatureAccess).toHaveBeenCalledWith('user-uuid', FEATURE_KEYS.ADVANCED_ANALYTICS);
      expect(mockHasFeatureAccess).not.toHaveBeenCalled();
      expect(rep.status).toHaveBeenCalledWith(402);
    });

    it('gate injetado que retorna true não bloqueia a requisição', async () => {
      const customGate: FeatureGate = {
        hasFeatureAccess: jest.fn().mockResolvedValue(true),
      };

      const handler = checkFeature(FEATURE_KEYS.AI_CATEGORIZATION, customGate);
      await handler(req, rep);

      expect(rep.status).not.toHaveBeenCalled();
      expect(rep.send).not.toHaveBeenCalled();
    });
  });
});
