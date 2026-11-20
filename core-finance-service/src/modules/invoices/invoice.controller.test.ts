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

function request(filename: string, mimetype: string, body = 'a,b\n1,2') {
  return {
    user: { sub: 'user-1' },
    headers: {},
    log: { info: jest.fn(), error: jest.fn(), warn: jest.fn() },
    file: jest.fn().mockResolvedValue({ filename, mimetype, toBuffer: async () => Buffer.from(body) }),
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
