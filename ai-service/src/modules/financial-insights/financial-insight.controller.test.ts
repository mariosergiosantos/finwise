jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { hasFeatureAccess: jest.fn() },
}));

jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserConsent: jest.fn(),
}));

jest.mock('../../lib/core-finance-service.client', () => ({
  ...jest.requireActual('../../lib/core-finance-service.client'),
  coreFinanceServiceClient: { getAnalyticsContext: jest.fn() },
}));

jest.mock('./financial-insight.service', () => ({
  financialInsightsService: { generate: jest.fn(), getRecent: jest.fn() },
}));

import { getInternalUserConsent } from '../../lib/auth-service.client';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { coreFinanceServiceClient, InvalidInsightsContextError } from '../../lib/core-finance-service.client';
import {
  generateFinancialInsightsHandler,
  generateInsightsForUserHandler,
  getFinancialInsightsHandler,
} from './financial-insight.controller';
import { InvalidAiResponseError } from './financial-insight.errors';
import { financialInsightsService } from './financial-insight.service';

const hasFeatureAccess = billingFeatureGateClient.hasFeatureAccess as jest.Mock;
const getConsent = getInternalUserConsent as jest.Mock;
const getContext = coreFinanceServiceClient.getAnalyticsContext as jest.Mock;
const generate = financialInsightsService.generate as jest.Mock;
const getRecent = financialInsightsService.getRecent as jest.Mock;

const USER_ID = '11111111-1111-4111-8111-111111111111';
const CONTEXT = { period: { label: 'novembro de 2026 (dia 18 de 30)' }, summary: {}, signals: [] };
const GENERATED = [{ id: 'i1', userId: USER_ID, title: 'Dica', description: 'Revise', savingsAmount: 0, type: 'tip' }];

function makeReply() {
  const reply: any = {};
  reply.status = jest.fn(() => reply);
  reply.send = jest.fn(() => reply);
  return reply;
}

function makePublicRequest(planType?: string) {
  return {
    user: { sub: USER_ID, token: 'jwt', planType },
    log: { error: jest.fn(), warn: jest.fn(), info: jest.fn() },
  } as any;
}

describe('generateInsightsForUserHandler (POST /ai-insights/generate)', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    getConsent.mockResolvedValue({ aiProcessing: true });
    getContext.mockResolvedValue(CONTEXT);
    generate.mockResolvedValue(GENERATED);
  });

  describe('gate de plano pelo billing (bug 7)', () => {
    it('responde 402 quando o billing nega ai_categorization, mesmo com planType PRO no token', async () => {
      hasFeatureAccess.mockResolvedValue(false);
      const reply = makeReply();

      await generateInsightsForUserHandler(makePublicRequest('PRO'), reply);

      expect(hasFeatureAccess).toHaveBeenCalledWith(USER_ID, 'ai_categorization');
      expect(reply.status).toHaveBeenCalledWith(402);
      expect(reply.send).toHaveBeenCalledWith({ message: 'Insights de IA disponíveis apenas nos planos Pro e Família.' });
      expect(generate).not.toHaveBeenCalled();
    });

    it('gera insights quando o billing libera, mesmo com planType FREE no token (upgrade sem renovar o JWT)', async () => {
      hasFeatureAccess.mockResolvedValue(true);
      const reply = makeReply();

      await generateInsightsForUserHandler(makePublicRequest('FREE'), reply);

      expect(getContext).toHaveBeenCalledWith(USER_ID);
      expect(generate).toHaveBeenCalledWith(USER_ID, CONTEXT);
      expect(reply.status).toHaveBeenCalledWith(200);
      expect(reply.send).toHaveBeenCalledWith(GENERATED);
    });

    it('responde 503 quando o billing falha (fail-closed)', async () => {
      hasFeatureAccess.mockRejectedValue(new Error('Billing service feature lookup failed with status 503'));
      const request = makePublicRequest();
      const reply = makeReply();

      await generateInsightsForUserHandler(request, reply);

      expect(reply.status).toHaveBeenCalledWith(503);
      expect(reply.send).toHaveBeenCalledWith({ message: 'Não foi possível verificar o seu plano. Tente novamente.' });
      expect(request.log.error).toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
    });
  });

  describe('consentimento de IA (bug 9)', () => {
    beforeEach(() => hasFeatureAccess.mockResolvedValue(true));

    it('responde 403 AI_PROCESSING_DISABLED quando aiProcessing é false', async () => {
      getConsent.mockResolvedValue({ aiProcessing: false });
      const reply = makeReply();

      await generateInsightsForUserHandler(makePublicRequest(), reply);

      expect(getConsent).toHaveBeenCalledWith(USER_ID);
      expect(reply.status).toHaveBeenCalledWith(403);
      expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ code: 'AI_PROCESSING_DISABLED' }));
      expect(getContext).not.toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
    });

    it('responde 503 quando o auth-service falha', async () => {
      getConsent.mockRejectedValue(new Error('auth down'));
      const reply = makeReply();

      await generateInsightsForUserHandler(makePublicRequest(), reply);

      expect(reply.status).toHaveBeenCalledWith(503);
      expect(generate).not.toHaveBeenCalled();
    });

    it('segue quando o usuário não tem registro de consentimento (null)', async () => {
      getConsent.mockResolvedValue(null);
      const reply = makeReply();

      await generateInsightsForUserHandler(makePublicRequest(), reply);

      expect(reply.status).toHaveBeenCalledWith(200);
    });

    it('checa o plano antes do consentimento (FREE sem consentimento recebe 402)', async () => {
      hasFeatureAccess.mockResolvedValue(false);
      getConsent.mockResolvedValue({ aiProcessing: false });
      const reply = makeReply();

      await generateInsightsForUserHandler(makePublicRequest(), reply);

      expect(reply.status).toHaveBeenCalledWith(402);
      expect(getConsent).not.toHaveBeenCalled();
    });
  });

  describe('resposta inválida da IA (bug 11)', () => {
    beforeEach(() => hasFeatureAccess.mockResolvedValue(true));

    it('responde 502 com mensagem própria quando a IA devolve resposta fora do contrato', async () => {
      generate.mockRejectedValue(new InvalidAiResponseError('nenhum item válido'));
      const reply = makeReply();

      await generateInsightsForUserHandler(makePublicRequest(), reply);

      expect(reply.status).toHaveBeenCalledWith(502);
      expect(reply.send).toHaveBeenCalledWith({ message: 'A IA devolveu uma resposta inválida. Tente novamente.' });
    });

    it('responde 502 com mensagem genérica quando o contexto do core é inválido ou antigo', async () => {
      getContext.mockRejectedValue(new InvalidInsightsContextError());
      const request = makePublicRequest();
      const reply = makeReply();

      await generateInsightsForUserHandler(request, reply);

      expect(reply.status).toHaveBeenCalledWith(502);
      expect(reply.send).toHaveBeenCalledWith({ message: 'Não foi possível gerar os insights agora. Tente novamente.' });
      expect(request.log.warn).toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
    });

    it('mantém 500 para outras falhas', async () => {
      generate.mockRejectedValue(new Error('Gemini e LM Studio indisponíveis'));
      const reply = makeReply();

      await generateInsightsForUserHandler(makePublicRequest(), reply);

      expect(reply.status).toHaveBeenCalledWith(500);
      expect(reply.send).toHaveBeenCalledWith({ message: 'Erro ao gerar insights financeiros.' });
    });
  });
});

function makeInternalRequest(body: unknown) {
  return { body, log: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } } as any;
}

describe('generateFinancialInsightsHandler (POST /internal/financial-insights)', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    getConsent.mockResolvedValue({ aiProcessing: true });
    generate.mockResolvedValue(GENERATED);
  });

  it('responde 400 sem userId e não chama a IA', async () => {
    const reply = makeReply();

    await generateFinancialInsightsHandler(makeInternalRequest({ context: {} }), reply);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ message: 'Validation Error' }));
    expect(getConsent).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it('responde 403 quando aiProcessing é false (bug 9)', async () => {
    getConsent.mockResolvedValue({ aiProcessing: false });
    const reply = makeReply();

    await generateFinancialInsightsHandler(makeInternalRequest({ userId: USER_ID, context: { signals: [] } }), reply);

    expect(reply.status).toHaveBeenCalledWith(403);
    expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ code: 'AI_PROCESSING_DISABLED' }));
    expect(generate).not.toHaveBeenCalled();
  });

  it('responde 503 quando o auth-service falha (bug 9)', async () => {
    getConsent.mockRejectedValue(new Error('auth down'));
    const reply = makeReply();

    await generateFinancialInsightsHandler(makeInternalRequest({ userId: USER_ID, context: { signals: [] } }), reply);

    expect(reply.status).toHaveBeenCalledWith(503);
    expect(generate).not.toHaveBeenCalled();
  });

  it('gera e devolve { insights } com consentimento', async () => {
    const reply = makeReply();

    await generateFinancialInsightsHandler(
      makeInternalRequest({ userId: USER_ID, context: { period: { label: 'novembro de 2026' }, summary: { income: 5000 } } }),
      reply,
    );

    expect(getConsent).toHaveBeenCalledWith(USER_ID);
    expect(generate).toHaveBeenCalledWith(USER_ID, {
      period: { label: 'novembro de 2026' },
      summary: { income: 5000 },
      signals: [],
    });
    expect(reply.status).toHaveBeenCalledWith(200);
    expect(reply.send).toHaveBeenCalledWith({ insights: GENERATED });
  });

  it('valida o contexto com o parse tolerante (descarta sinal malformado)', async () => {
    const signal = { id: 'budget_over:Mercado', kind: 'budget_over', severity: 'high', facts: { spentLabel: 'R$ 1,00' }, target: 'budgets' };
    const reply = makeReply();

    await generateFinancialInsightsHandler(
      makeInternalRequest({ userId: USER_ID, context: { signals: [signal, { id: 'quebrado' }] } }),
      reply,
    );

    expect(generate).toHaveBeenCalledWith(USER_ID, { signals: [signal] });
    expect(reply.status).toHaveBeenCalledWith(200);
  });

  it.each([
    ['contexto que não parseia', { summary: 'x' }],
    ['contexto do core antigo', { summary: { totalIncome: 5000 }, subscriptions: [], recent_transactions: [] }],
  ])('responde 400 com %s e não chama a IA', async (_caso, context) => {
    const reply = makeReply();

    await generateFinancialInsightsHandler(makeInternalRequest({ userId: USER_ID, context }), reply);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Validation Error', errors: [{ path: ['context'], message: 'Contexto de insights inválido' }] });
    expect(getConsent).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });
});

function makeInternalQueryRequest(query: unknown) {
  return { query, log: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } } as any;
}

describe('getFinancialInsightsHandler (GET /internal/financial-insights) — bug 15', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('responde 400 sem userId e não chama o service', async () => {
    const reply = makeReply();

    await getFinancialInsightsHandler(makeInternalQueryRequest({}), reply);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ message: 'Validation Error' }));
    expect(getRecent).not.toHaveBeenCalled();
  });

  it('responde 400 quando userId não é UUID', async () => {
    const reply = makeReply();

    await getFinancialInsightsHandler(makeInternalQueryRequest({ userId: 'not-a-uuid' }), reply);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ message: 'Validation Error' }));
    expect(getRecent).not.toHaveBeenCalled();
  });

  it('devolve os insights do usuário quando userId é um UUID válido', async () => {
    const reply = makeReply();
    getRecent.mockResolvedValue(GENERATED);

    await getFinancialInsightsHandler(makeInternalQueryRequest({ userId: USER_ID }), reply);

    expect(getRecent).toHaveBeenCalledWith(USER_ID);
    expect(reply.status).toHaveBeenCalledWith(200);
    expect(reply.send).toHaveBeenCalledWith({ insights: GENERATED });
  });
});
