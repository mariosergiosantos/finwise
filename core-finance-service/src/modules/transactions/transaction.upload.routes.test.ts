jest.mock('../../lib/prisma', () => ({ prisma: {} }));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { hasFeatureAccess: jest.fn() },
}));

jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserConsent: jest.fn(),
  getInternalUserById: jest.fn(),
  getInternalNotificationPreferences: jest.fn(),
}));

jest.mock('./transaction.service', () => ({
  transactionService: { processUpload: jest.fn() },
}));

import { app } from '../../app';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { transactionService } from './transaction.service';

const hasFeatureAccess = billingFeatureGateClient.hasFeatureAccess as jest.Mock;
const getConsent = getInternalUserConsent as jest.Mock;
const processUpload = transactionService.processUpload as jest.Mock;

const userId = '5c1f7d2e-8a4b-4c3d-9e6f-1a2b3c4d5e6f';
const boundary = 'upload-unit-boundary';

function uploadCsv() {
  const token = app.jwt.sign({ sub: userId });
  const payload = [
    `--${boundary}`,
    'Content-Disposition: form-data; name="file"; filename="extrato.csv"',
    'Content-Type: text/csv',
    '',
    'data;descricao;valor\n10/09/2026;Padaria;12,50',
    `--${boundary}--`,
    '',
  ].join('\r\n');

  return app.inject({
    method: 'POST',
    url: '/transactions/upload',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload,
  });
}

describe('POST /transactions/upload — consentimento de IA (bug 9)', () => {
  beforeAll(async () => {
    await app.ready();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    hasFeatureAccess.mockResolvedValue(true);
  });

  afterAll(async () => {
    await app.close();
  });

  it('responde 403 AI_PROCESSING_DISABLED e nao processa o arquivo quando aiProcessing=false', async () => {
    getConsent.mockResolvedValue({
      cookiesFunctional: true,
      cookiesAnalytics: true,
      marketingEmails: false,
      aiProcessing: false,
      updatedAt: '2026-09-24T00:00:00.000Z',
    });

    const response = await uploadCsv();

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({
      message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.',
      code: 'AI_PROCESSING_DISABLED',
    });
    expect(getConsent).toHaveBeenCalledWith(userId);
    expect(processUpload).not.toHaveBeenCalled();
  });

  it('processa o upload quando o auth nao tem registro de consentimento (null)', async () => {
    getConsent.mockResolvedValue(null);
    processUpload.mockResolvedValue({ uploaded: [] });

    const response = await uploadCsv();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ uploaded: [] });
    expect(processUpload).toHaveBeenCalledWith(userId, expect.any(Buffer), 'text/csv', 'extrato.csv', expect.anything());
  });

  it('checa o plano antes do consentimento: sem ai_categorization responde 402 sem consultar o auth', async () => {
    hasFeatureAccess.mockResolvedValue(false);

    const response = await uploadCsv();

    expect(response.statusCode).toBe(402);
    expect(response.json()).toMatchObject({ featureKey: 'ai_categorization' });
    expect(getConsent).not.toHaveBeenCalled();
    expect(processUpload).not.toHaveBeenCalled();
  });
});
