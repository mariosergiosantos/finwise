// BIL-01 (auditoria QA 2026-11-21): sem pagamentos e sem a troca de plano de demonstração
// liberada (padrão em produção), PUT /subscriptions/me/plan dava PRO de graça a qualquer usuário.
jest.mock('../../config/env', () => ({
  env: {
    PAYMENTS_ENABLED: false,
    ALLOW_DEMO_PLAN_CHANGE: false,
    PAYMENT_PROVIDER: 'stripe',
  },
}));

jest.mock('../../lib/prisma', () => ({
  prisma: {
    plan: { findUnique: jest.fn() },
    userSubscription: { findUnique: jest.fn(), upsert: jest.fn() },
  },
}));

jest.mock('../../lib/redis', () => ({
  redis: { get: jest.fn(), set: jest.fn(), del: jest.fn() },
}));

jest.mock('../../lib/events', () => ({ publishPlanUpdated: jest.fn() }));
jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserByEmail: jest.fn(),
  getInternalUserById: jest.fn(),
}));
jest.mock('../../lib/notification-service.client', () => ({
  notificationServiceClient: { sendTransactionalEmail: jest.fn() },
}));

import { PlanType } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { BillingService } from './billing.service';

describe('BillingService.updateCurrentPlan — PAYMENTS_ENABLED=false e ALLOW_DEMO_PLAN_CHANGE=false', () => {
  const service = new BillingService();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([PlanType.PRO, PlanType.FAMILY])(
    'recusa o plano pago %s sem tocar no banco',
    async (planType) => {
      await expect(service.updateCurrentPlan('user-1', planType)).resolves.toEqual({
        paidPlanUnavailable: true,
      });

      expect(prisma.plan.findUnique).not.toHaveBeenCalled();
      expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
    },
  );

  it('continua deixando voltar ao FREE', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.updateCurrentPlan('user-1', PlanType.FREE)).resolves.toEqual({
      planNotFound: true,
    });
    expect(prisma.plan.findUnique).toHaveBeenCalledWith({
      where: { type: PlanType.FREE },
      select: { id: true, type: true, isActive: true, name: true },
    });
  });
});
