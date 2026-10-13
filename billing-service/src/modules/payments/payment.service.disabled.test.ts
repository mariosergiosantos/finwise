jest.mock('../../config/env', () => ({
  env: {
    PAYMENTS_ENABLED: false,
    PAYMENT_PROVIDER: 'stripe',
    // Par de teste fixo (nao e segredo de producao) — so precisa ser um JWK Ed25519
    // valido para o import transitivo de src/lib/internal-jwt.ts nao falhar; este
    // teste nao exercita nenhum comportamento de JWT interno.
    INTERNAL_JWT_PRIVATE_KEY:
      '{"crv":"Ed25519","d":"gGBikMKhAruhPUPm41_KDt61mDN4DE0uts-1t9fMD1Q","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"}',
    INTERNAL_JWT_PUBLIC_KEYS: '{}',
  },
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
