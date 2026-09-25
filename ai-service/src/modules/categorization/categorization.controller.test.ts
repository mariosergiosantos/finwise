jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { hasFeatureAccess: jest.fn() },
}));

jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserConsent: jest.fn(),
}));

jest.mock('./categorization.service', () => ({
  categorizationService: {
    extractTransactionsFromText: jest.fn(),
    categorizeTransactionsBatch: jest.fn(),
  },
}));

import { getInternalUserConsent } from '../../lib/auth-service.client';
import { extractTransactionsHandler } from './categorization.controller';
import { categorizationService } from './categorization.service';

const getConsent = getInternalUserConsent as jest.Mock;
const extract = categorizationService.extractTransactionsFromText as jest.Mock;

const USER_ID = '11111111-1111-4111-8111-111111111111';
const EXTRACTED = [{ description: 'PADARIA PAORAO', amount: -25.5, date: '2026-05-10' }];

function makeReply() {
  const reply: any = {};
  reply.status = jest.fn(() => reply);
  reply.send = jest.fn(() => reply);
  return reply;
}

function makeRequest(body: unknown) {
  return { body, log: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } } as any;
}

describe('extractTransactionsHandler (POST /internal/extract)', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    getConsent.mockResolvedValue({ aiProcessing: true });
    extract.mockResolvedValue(EXTRACTED);
  });

  it('responde 400 sem userId e não chama a IA', async () => {
    const reply = makeReply();

    await extractTransactionsHandler(makeRequest({ text: 'Extrato: PADARIA PAORAO 25,50' }), reply);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ message: 'Validation Error' }));
    expect(getConsent).not.toHaveBeenCalled();
    expect(extract).not.toHaveBeenCalled();
  });

  it('responde 403 AI_PROCESSING_DISABLED quando aiProcessing é false (bug 9)', async () => {
    getConsent.mockResolvedValue({ aiProcessing: false });
    const reply = makeReply();

    await extractTransactionsHandler(makeRequest({ userId: USER_ID, text: 'Extrato' }), reply);

    expect(reply.status).toHaveBeenCalledWith(403);
    expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ code: 'AI_PROCESSING_DISABLED' }));
    expect(extract).not.toHaveBeenCalled();
  });

  it('responde 503 quando o auth-service falha (bug 9)', async () => {
    getConsent.mockRejectedValue(new Error('auth down'));
    const reply = makeReply();

    await extractTransactionsHandler(makeRequest({ userId: USER_ID, text: 'Extrato' }), reply);

    expect(reply.status).toHaveBeenCalledWith(503);
    expect(extract).not.toHaveBeenCalled();
  });

  it('extrai as transações quando há consentimento', async () => {
    const reply = makeReply();

    await extractTransactionsHandler(makeRequest({ userId: USER_ID, text: 'Extrato: PADARIA PAORAO 25,50' }), reply);

    expect(getConsent).toHaveBeenCalledWith(USER_ID);
    expect(extract).toHaveBeenCalledWith('Extrato: PADARIA PAORAO 25,50');
    expect(reply.status).toHaveBeenCalledWith(200);
    expect(reply.send).toHaveBeenCalledWith({ transactions: EXTRACTED });
  });
});
