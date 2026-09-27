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

import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { categorizeSyncHandler, extractTransactionsHandler } from './categorization.controller';
import { categorizationService } from './categorization.service';

const getConsent = getInternalUserConsent as jest.Mock;
const extract = categorizationService.extractTransactionsFromText as jest.Mock;
const hasFeatureAccess = billingFeatureGateClient.hasFeatureAccess as jest.Mock;
const categorizeBatch = categorizationService.categorizeTransactionsBatch as jest.Mock;

const USER_ID = '11111111-1111-4111-8111-111111111111';
const EXTRACTED = [{ description: 'PADARIA PAORAO', amount: -25.5, date: '2026-05-10' }];
const SAMPLE_TRANSACTIONS = [{ description: 'PADARIA', amount: -100 }];
const SAMPLE_CATEGORIES = [{ id: 'cat-1', name: 'Alimentação' }];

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

describe('categorizeSyncHandler (POST /internal/categorize)', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    hasFeatureAccess.mockResolvedValue(true);
    getConsent.mockResolvedValue({ aiProcessing: true });
    categorizeBatch.mockResolvedValue([]);
  });

  it('responde 400 sem userId e não chama billing, consentimento nem categorização (achado 8 — userId undefined vazaria o filtro do Prisma)', async () => {
    const reply = makeReply();

    await categorizeSyncHandler(makeRequest({ transactions: SAMPLE_TRANSACTIONS, categories: SAMPLE_CATEGORIES }), reply);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ message: 'Validation Error' }));
    expect(hasFeatureAccess).not.toHaveBeenCalled();
    expect(getConsent).not.toHaveBeenCalled();
    expect(categorizeBatch).not.toHaveBeenCalled();
  });

  it('responde 400 quando userId não é um UUID', async () => {
    const reply = makeReply();

    await categorizeSyncHandler(
      makeRequest({ userId: 'nao-e-uuid', transactions: SAMPLE_TRANSACTIONS, categories: SAMPLE_CATEGORIES }),
      reply,
    );

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(categorizeBatch).not.toHaveBeenCalled();
  });

  it('responde 400 sem transactions/categories', async () => {
    const reply = makeReply();

    await categorizeSyncHandler(makeRequest({ userId: USER_ID, transactions: [], categories: [] }), reply);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(categorizeBatch).not.toHaveBeenCalled();
  });

  it('categoriza quando o payload é válido', async () => {
    const reply = makeReply();

    await categorizeSyncHandler(
      makeRequest({ userId: USER_ID, transactions: SAMPLE_TRANSACTIONS, categories: SAMPLE_CATEGORIES }),
      reply,
    );

    expect(categorizeBatch).toHaveBeenCalledWith(SAMPLE_TRANSACTIONS, USER_ID, SAMPLE_CATEGORIES);
    expect(reply.status).toHaveBeenCalledWith(200);
  });
});
