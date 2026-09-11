jest.mock('../../config/env', () => ({
  env: { PAYMENTS_ENABLED: false, PAYMENT_PROVIDER: 'stripe' },
}));

jest.mock('../../lib/prisma', () => ({ prisma: { plan: { findUnique: jest.fn() } } }));

import { PlanType } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { PaymentService } from './payment.service';

describe('PaymentService.createCheckout — PAYMENTS_ENABLED=false', () => {
  const service = new PaymentService();

  it('rejects checkout creation without touching the database', async () => {
    await expect(service.createCheckout('user-1', PlanType.PRO)).resolves.toEqual({
      success: false,
      statusCode: 409,
      reason: 'Pagamentos não estão habilitados neste ambiente.',
    });
    expect(prisma.plan.findUnique).not.toHaveBeenCalled();
  });
});
