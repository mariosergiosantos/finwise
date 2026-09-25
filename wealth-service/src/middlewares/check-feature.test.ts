jest.mock('../lib/billing-service.client', () => ({
  billingServiceClient: { hasFeatureAccess: jest.fn() },
}));

import { billingServiceClient } from '../lib/billing-service.client';
import { FEATURE_KEYS } from '../lib/feature-keys';
import { checkFeature, FeatureGateUnavailableError } from './check-feature';

function makeRequest(sub = 'user-1') {
  return { user: { sub, token: 'token' }, log: { warn: jest.fn() } } as any;
}

function makeReply() {
  const reply: any = {};
  reply.status = jest.fn(() => reply);
  reply.send = jest.fn(() => reply);
  return reply;
}

describe('checkFeature', () => {
  it('deixa a requisicao seguir quando o plano tem a feature', async () => {
    const gate = { hasFeatureAccess: jest.fn().mockResolvedValue(true) };
    const reply = makeReply();

    await checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT, gate)(makeRequest(), reply);

    expect(gate.hasFeatureAccess).toHaveBeenCalledWith('user-1', 'wealth_management');
    expect(reply.status).not.toHaveBeenCalled();
  });

  it('responde 402 com featureKey e upgradeHint quando o plano nao tem a feature', async () => {
    const gate = { hasFeatureAccess: jest.fn().mockResolvedValue(false) };
    const reply = makeReply();

    await checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT, gate)(makeRequest(), reply);

    expect(reply.status).toHaveBeenCalledWith(402);
    expect(reply.send).toHaveBeenCalledWith({
      message: 'Esta funcionalidade requer um plano superior.',
      featureKey: 'wealth_management',
      upgradeHint:
        'Veja os planos disponiveis em GET /plans ou ative o trial em POST /subscriptions/trial.',
    });
  });

  it('lanca erro 503 (sem responder 402) quando o billing falha', async () => {
    const gate = { hasFeatureAccess: jest.fn().mockRejectedValue(new Error('status 500')) };
    const reply = makeReply();
    const request = makeRequest();

    const run = checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT, gate)(request, reply);

    await expect(run).rejects.toBeInstanceOf(FeatureGateUnavailableError);
    await expect(run).rejects.toMatchObject({
      statusCode: 503,
      message: 'Não foi possível verificar o seu plano agora. Tente novamente em instantes.',
    });
    expect(reply.status).not.toHaveBeenCalled();
    expect(request.log.warn).toHaveBeenCalledWith(
      { featureKey: 'wealth_management', error: 'status 500' },
      'Feature gate lookup failed',
    );
  });

  it('registra aviso com a mensagem crua quando o billing rejeita com valor que nao e Error', async () => {
    const gate = { hasFeatureAccess: jest.fn().mockRejectedValue('timeout') };
    const request = makeRequest();

    await expect(
      checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT, gate)(request, makeReply()),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(request.log.warn).toHaveBeenCalledWith(
      { featureKey: 'wealth_management', error: 'timeout' },
      'Feature gate lookup failed',
    );
  });

  it('usa o cliente do billing como gate padrao', async () => {
    (billingServiceClient.hasFeatureAccess as jest.Mock).mockResolvedValue(true);

    await checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT)(makeRequest('user-2'), makeReply());

    expect(billingServiceClient.hasFeatureAccess).toHaveBeenCalledWith('user-2', 'wealth_management');
  });
});
