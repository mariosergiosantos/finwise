jest.mock('../lib/billing-service.client', () => ({
  billingFeatureGateClient: { hasFeatureAccess: jest.fn() },
}));

import { checkFeature } from './check-feature';

function makeReply() {
  const reply: any = {};
  reply.status = jest.fn(() => reply);
  reply.send = jest.fn(() => reply);
  return reply;
}

describe('checkFeature', () => {
  it('permite quando o gate concede acesso', async () => {
    const gate = { hasFeatureAccess: jest.fn().mockResolvedValue(true) };
    const reply = makeReply();
    await checkFeature('budgets_active' as any, gate)({ user: { sub: 'user-1' } } as any, reply);
    expect(gate.hasFeatureAccess).toHaveBeenCalledWith('user-1', 'budgets_active');
    expect(reply.status).not.toHaveBeenCalled();
  });

  it('responde 402 quando sem acesso', async () => {
    const gate = { hasFeatureAccess: jest.fn().mockResolvedValue(false) };
    const reply = makeReply();
    await checkFeature('budgets_active' as any, gate)({ user: { sub: 'user-1' } } as any, reply);
    expect(reply.status).toHaveBeenCalledWith(402);
    expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ featureKey: 'budgets_active' }));
  });

  it('com o gate fora do ar não libera: lança erro 503 e não responde 402', async () => {
    const gate = { hasFeatureAccess: jest.fn().mockRejectedValue(new Error('billing down')) };
    const reply = makeReply();

    await expect(
      checkFeature('wealth_management' as any, gate)({ user: { sub: 'user-1' }, log: { warn: jest.fn() } } as any, reply),
    ).rejects.toMatchObject({
      statusCode: 503,
      message: 'Não foi possível verificar o seu plano agora. Tente novamente em instantes.',
    });
    expect(reply.status).not.toHaveBeenCalled();
  });

  it('usa o gate padrão (billing client) quando não injetado', async () => {
    const { billingFeatureGateClient } = require('../lib/billing-service.client');
    (billingFeatureGateClient.hasFeatureAccess as jest.Mock).mockResolvedValue(true);
    const reply = makeReply();
    await checkFeature('ai_categorization' as any)({ user: { sub: 'u2' } } as any, reply);
    expect(billingFeatureGateClient.hasFeatureAccess).toHaveBeenCalledWith('u2', 'ai_categorization');
  });
});
