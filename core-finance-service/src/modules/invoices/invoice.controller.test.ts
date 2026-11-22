jest.mock('./invoice.service', () => ({
  invoiceService: { checkAiConsent: jest.fn(), parseInvoice: jest.fn() },
}));
jest.mock('../categorization/transaction-categorizer', () => ({
  transactionCategorizer: { hasAccess: jest.fn() },
}));
jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { hasFeatureAccess: jest.fn() },
}));

import { InvoiceController } from './invoice.controller';
import { invoiceService } from './invoice.service';
import { transactionCategorizer } from '../categorization/transaction-categorizer';
import { billingFeatureGateClient } from '../../lib/billing-service.client';

const consent = invoiceService.checkAiConsent as jest.Mock;
const parse = invoiceService.parseInvoice as jest.Mock;
const aiAccess = transactionCategorizer.hasAccess as jest.Mock;
const parsingAccess = billingFeatureGateClient.hasFeatureAccess as jest.Mock;

function reply() {
  const r: any = {};
  r.status = jest.fn().mockReturnValue(r);
  r.send = jest.fn().mockReturnValue(r);
  return r;
}

const BODY = 'a,b\n1,2';

function request(filename: string, mimetype: string, body = BODY, fields: Record<string, string> = {}) {
  // Campos de texto enviados antes do arquivo chegam em `data.fields` (@fastify/multipart).
  const multipartFields = Object.fromEntries(
    Object.entries(fields).map(([name, value]) => [name, { type: 'field', fieldname: name, value }]),
  );
  return {
    user: { sub: 'user-1' },
    headers: {},
    log: { info: jest.fn(), error: jest.fn(), warn: jest.fn() },
    file: jest.fn().mockResolvedValue({ filename, mimetype, fields: multipartFields, toBuffer: async () => Buffer.from(body) }),
  } as any;
}

beforeEach(() => {
  jest.resetAllMocks();
  consent.mockResolvedValue(true);
  aiAccess.mockResolvedValue(false);
  parsingAccess.mockResolvedValue(false);
  parse.mockResolvedValue({ fileName: 'x.csv', totalFound: 1, transactions: [] });
});

// Plano Gratuito: o CSV (sem IA) e liberado; PDF e a IA seguem nos planos pagos.
describe('InvoiceController.parse — plano Gratuito', () => {
  it('importa CSV sem o recurso invoice_parsing', async () => {
    const res = reply();

    await InvoiceController.parse(request('extrato.csv', 'text/csv'), res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(parse).toHaveBeenCalled();
  });

  it('reconhece CSV pela extensao mesmo com mimetype generico', async () => {
    const res = reply();

    await InvoiceController.parse(request('extrato.CSV', 'application/octet-stream'), res);

    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('PDF sem o recurso responde 402, sem ler o arquivo', async () => {
    const res = reply();

    await InvoiceController.parse(request('fatura.pdf', 'application/pdf'), res);

    expect(res.status).toHaveBeenCalledWith(402);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ featureKey: 'invoice_parsing' }));
    expect(parse).not.toHaveBeenCalled();
  });

  it('PDF com o recurso (plano pago) segue', async () => {
    parsingAccess.mockResolvedValue(true);
    const res = reply();

    await InvoiceController.parse(request('fatura.pdf', 'application/pdf'), res);

    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('sem consentimento de IA, quem NAO tem IA importa mesmo assim (a IA nao sera usada)', async () => {
    consent.mockResolvedValue(false);
    const res = reply();

    await InvoiceController.parse(request('extrato.csv', 'text/csv'), res);

    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('sem consentimento de IA, quem TEM IA continua recebendo 403 AI_PROCESSING_DISABLED', async () => {
    consent.mockResolvedValue(false);
    aiAccess.mockResolvedValue(true);
    const res = reply();

    await InvoiceController.parse(request('extrato.csv', 'text/csv'), res);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ code: 'AI_PROCESSING_DISABLED' }));
  });

  it('falha ao consultar o plano responde 503, nao libera PDF', async () => {
    parsingAccess.mockRejectedValue(new Error('billing fora'));
    const res = reply();

    await expect(InvoiceController.parse(request('fatura.pdf', 'application/pdf'), res)).rejects.toMatchObject({ statusCode: 503 });
    expect(parse).not.toHaveBeenCalled();
  });
});

describe('InvoiceController.parse — teto de linhas (IMP-07)', () => {
  it('arquivo com linhas demais responde 413 com a mensagem clara e os números', async () => {
    parse.mockResolvedValue({ tooManyRows: true, found: 2500, max: 1000 });
    const res = reply();

    await InvoiceController.parse(request('extrato.csv', 'text/csv'), res);

    expect(res.status).toHaveBeenCalledWith(413);
    expect(res.send).toHaveBeenCalledWith({
      message: expect.stringMatching(/2\.?500 lançamentos.*máximo de 1\.?000/),
      code: 'INVOICE_TOO_MANY_ROWS',
      found: 2500,
      max: 1000,
    });
  });
});

describe('InvoiceController.parse — conta escolhida (IMP-03)', () => {
  const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';

  it('repassa a conta escolhida ao service', async () => {
    const res = reply();

    await InvoiceController.parse(request('extrato.csv', 'text/csv', BODY, { accountId: ACCOUNT_ID }), res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(parse).toHaveBeenCalledWith('user-1', expect.any(Buffer), 'text/csv', 'extrato.csv', { accountId: ACCOUNT_ID });
  });

  it('sem campos manda opções vazias', async () => {
    await InvoiceController.parse(request('extrato.csv', 'text/csv'), reply());

    expect(parse).toHaveBeenCalledWith('user-1', expect.any(Buffer), 'text/csv', 'extrato.csv', {});
  });

  it('converte mês/ano de referência em número (IMP-04)', async () => {
    await InvoiceController.parse(request('fatura.csv', 'text/csv', BODY, { referenceMonth: '1', referenceYear: '2026' }), reply());

    expect(parse).toHaveBeenCalledWith('user-1', expect.any(Buffer), 'text/csv', 'fatura.csv', { referenceMonth: 1, referenceYear: 2026 });
  });

  it('mês de referência fora de 1-12 responde 400', async () => {
    const res = reply();

    await InvoiceController.parse(request('fatura.csv', 'text/csv', BODY, { referenceMonth: '13', referenceYear: '2026' }), res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(parse).not.toHaveBeenCalled();
  });

  it('accountId inválido responde 400 sem parsear', async () => {
    const res = reply();

    await InvoiceController.parse(request('extrato.csv', 'text/csv', BODY, { accountId: 'nao-e-uuid' }), res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(parse).not.toHaveBeenCalled();
  });

  it('conta que não é do usuário responde 400', async () => {
    parse.mockResolvedValue({ accountNotFound: true });
    const res = reply();

    await InvoiceController.parse(request('extrato.csv', 'text/csv', BODY, { accountId: ACCOUNT_ID }), res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.send).toHaveBeenCalledWith({ message: 'Conta informada não encontrada.' });
  });
});
