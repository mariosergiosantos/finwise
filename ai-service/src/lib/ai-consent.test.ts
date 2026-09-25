jest.mock('./auth-service.client', () => ({
  getInternalUserConsent: jest.fn(),
}));

import { getInternalUserConsent } from './auth-service.client';
import {
  AI_CONSENT_UNAVAILABLE_RESPONSE,
  AI_PROCESSING_DISABLED_RESPONSE,
  enforceAiConsent,
} from './ai-consent';

const getConsent = getInternalUserConsent as jest.Mock;

function makeReply() {
  const reply: any = {};
  reply.status = jest.fn(() => reply);
  reply.send = jest.fn(() => reply);
  return reply;
}

function makeRequest() {
  return { log: { error: jest.fn() } } as any;
}

describe('enforceAiConsent', () => {
  beforeEach(() => jest.resetAllMocks());

  it('libera quando aiProcessing é true', async () => {
    getConsent.mockResolvedValue({ aiProcessing: true });
    const reply = makeReply();

    await expect(enforceAiConsent(makeRequest(), reply, 'user-1')).resolves.toBe(true);

    expect(getConsent).toHaveBeenCalledWith('user-1');
    expect(reply.status).not.toHaveBeenCalled();
  });

  it('libera quando o usuário não tem registro de consentimento (null)', async () => {
    getConsent.mockResolvedValue(null);
    const reply = makeReply();

    await expect(enforceAiConsent(makeRequest(), reply, 'user-1')).resolves.toBe(true);
    expect(reply.status).not.toHaveBeenCalled();
  });

  it('bloqueia com 403 AI_PROCESSING_DISABLED quando aiProcessing é false', async () => {
    getConsent.mockResolvedValue({ aiProcessing: false });
    const reply = makeReply();

    await expect(enforceAiConsent(makeRequest(), reply, 'user-1')).resolves.toBe(false);

    expect(reply.status).toHaveBeenCalledWith(403);
    expect(reply.send).toHaveBeenCalledWith(AI_PROCESSING_DISABLED_RESPONSE);
    expect(AI_PROCESSING_DISABLED_RESPONSE).toEqual({
      message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.',
      code: 'AI_PROCESSING_DISABLED',
    });
  });

  it('bloqueia com 503 quando o auth-service falha (fail-closed)', async () => {
    getConsent.mockRejectedValue(new Error('Auth service consent lookup failed with status 500'));
    const request = makeRequest();
    const reply = makeReply();

    await expect(enforceAiConsent(request, reply, 'user-1')).resolves.toBe(false);

    expect(request.log.error).toHaveBeenCalled();
    expect(reply.status).toHaveBeenCalledWith(503);
    expect(reply.send).toHaveBeenCalledWith(AI_CONSENT_UNAVAILABLE_RESPONSE);
    expect(AI_CONSENT_UNAVAILABLE_RESPONSE).toEqual({
      message: 'Não foi possível verificar o consentimento. Tente novamente.',
    });
  });
});
