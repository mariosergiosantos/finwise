jest.mock('../../config/env', () => ({
  env: {
    PAYMENTS_ENABLED: true,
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

describe('BillingService.updateCurrentPlan — PAYMENTS_ENABLED=true', () => {
  const service = new BillingService();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('blocks a paid upgrade and points to the checkout endpoint, without touching the database', async () => {
    await expect(service.updateCurrentPlan('user-1', PlanType.PRO)).resolves.toEqual({
      checkoutRequired: true,
    });

    expect(prisma.plan.findUnique).not.toHaveBeenCalled();
    expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
  });

  it('blocks a paid family upgrade as well', async () => {
    await expect(service.updateCurrentPlan('user-1', PlanType.FAMILY)).resolves.toEqual({
      checkoutRequired: true,
    });
  });

  it('does not short-circuit a downgrade to FREE with checkoutRequired', async () => {
    // Plano não encontrado força um retorno cedo antes de qualquer efeito colateral — o
    // suficiente para provar que o guard de PAYMENTS_ENABLED não interceptou o FREE.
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

describe('BillingService.applyCoupon — PAYMENTS_ENABLED=true (BIL-06)', () => {
  const service = new BillingService();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('recusa a rota legada: com billing real o cupom só vale no checkout, e nada é gasto', async () => {
    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      statusCode: 409,
      reason: 'Com pagamentos habilitados, o cupom é aplicado no checkout.',
    });

    expect(prisma.userSubscription.findUnique).not.toHaveBeenCalled();
    expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
  });
});
