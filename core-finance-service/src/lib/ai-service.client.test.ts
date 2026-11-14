jest.mock('../config/env', () => ({
  env: {
    IA_SERVICE_URL: 'http://ai-service:3004',
  },
}));

jest.mock('./logger-instance', () => ({
  getLogContext: jest.fn(() => ({ correlationId: 'cid-ai' })),
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

import { AiServiceClient } from './ai-service.client';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';

const client = new AiServiceClient('http://ai-service:3004');

const sampleCategories = [
  { id: 'cat-1', name: 'Alimentação', parent_id: null },
];

const sampleTransactions = [
  { description: 'PADARIA X', amount: -2500, date: '2026-05-10' },
];

describe('AiServiceClient', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (getLogContext as jest.Mock).mockReturnValue({ correlationId: 'cid-ai' });
    (signInternalToken as jest.Mock).mockReturnValue('signed-internal-token');
    global.fetch = jest.fn();
  });

  describe('categorize', () => {
    it('retorna resultados quando ai-service responde OK', async () => {
      const mockResults = [
        { ...sampleTransactions[0], categoryName: 'Alimentação', confidence: 0.9 },
      ];

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ results: mockResults, processedAt: '2026-05-24T00:00:00Z' }),
      });

      const results = await client.categorize('user-1', sampleTransactions, sampleCategories);

      expect(results).toHaveLength(1);
      expect(results[0].categoryName).toBe('Alimentação');
      expect(global.fetch).toHaveBeenCalledWith(
        expect.any(URL),
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({ 'x-service-token': 'signed-internal-token', 'x-correlation-id': 'cid-ai' }),
        }),
      );
    });

    it('retorna fallback Outros quando ai-service está indisponível (timeout)', async () => {
      (global.fetch as jest.Mock).mockRejectedValue(new Error('Connection refused'));

      const results = await client.categorize('user-1', sampleTransactions, sampleCategories);

      expect(results).toHaveLength(1);
      expect(results[0].categoryName).toBe('Outros');
      expect(results[0].subCategoryName).toBe('Outros/Não Classificado');
      expect(results[0].confidence).toBe(0);
      expect(results[0].description).toBe('PADARIA X');
    });

    it('retorna fallback Outros quando ai-service retorna status não-OK', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 503,
      });

      const results = await client.categorize('user-1', sampleTransactions, sampleCategories);

      expect(results[0].categoryName).toBe('Outros');
      expect(results[0].confidence).toBe(0);
    });

    it('envia userId, transactions e categories no body', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ results: [], processedAt: '2026-05-24T00:00:00Z' }),
      });

      await client.categorize('user-42', sampleTransactions, sampleCategories);

      const [, options] = (global.fetch as jest.Mock).mock.calls[0];
      const body = JSON.parse(options.body);
      expect(body.userId).toBe('user-42');
      expect(body.transactions).toEqual(sampleTransactions);
      expect(body.categories).toEqual(sampleCategories);
    });
  });

  describe('extractTransactions', () => {
    it('retorna array de transações extraídas quando ai-service responde OK', async () => {
      const mockTransactions = [
        { description: 'SALARIO', amount: 500000, date: '2026-05-01' },
      ];

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ transactions: mockTransactions }),
      });

      const result = await client.extractTransactions('user-1', 'Extrato do mês...');

      expect(result).toHaveLength(1);
      expect(result[0].description).toBe('SALARIO');
      expect(result[0].amount).toBe(500000);
    });

    it('retorna array vazio quando ai-service está indisponível', async () => {
      (global.fetch as jest.Mock).mockRejectedValue(new Error('Connection refused'));

      const result = await client.extractTransactions('user-1', 'texto qualquer');

      expect(result).toEqual([]);
    });

    it('retorna array vazio quando ai-service retorna status não-OK', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 500,
      });

      const result = await client.extractTransactions('user-1', 'texto qualquer');

      expect(result).toEqual([]);
    });

    it('envia userId e text no body com x-service-token', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ transactions: [] }),
      });

      await client.extractTransactions('user-42', 'meu extrato');

      const [, options] = (global.fetch as jest.Mock).mock.calls[0];
      expect(JSON.parse(options.body)).toEqual({ userId: 'user-42', text: 'meu extrato' });
      expect(options.headers['x-service-token']).toBe('signed-internal-token');
      expect(options.headers['x-correlation-id']).toBe('cid-ai');
    });
  });

  describe('generateFinancialInsights', () => {
    it('retorna insights quando resposta é ok', async () => {
      const insights = [
        {
          id: 'id-1',
          userId: 'user-1',
          title: 'Tip A',
          description: 'Desc A',
          savingsAmount: 0,
          type: 'tip',
          createdAt: '2026-05-24T00:00:00.000Z',
        },
      ];

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ insights }),
      });

      const result = await client.generateFinancialInsights('user-1', { summary: {} });

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('Tip A');
      expect(global.fetch).toHaveBeenCalledWith(
        expect.objectContaining({ href: expect.stringContaining('/internal/financial-insights') }),
        expect.objectContaining({ method: 'POST' }),
      );
    });

    it('retorna array vazio quando falha', async () => {
      (global.fetch as jest.Mock).mockRejectedValue(new Error('timeout'));

      const result = await client.generateFinancialInsights('user-1', {});

      expect(result).toEqual([]);
    });
  });

  describe('getFinancialInsights', () => {
    it('retorna insights recentes quando resposta é ok', async () => {
      const insights = [
        {
          id: 'id-2',
          userId: 'user-1',
          title: 'Alert B',
          description: 'Desc B',
          savingsAmount: 50,
          type: 'alert',
          createdAt: '2026-05-24T00:00:00.000Z',
        },
      ];

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ insights }),
      });

      const result = await client.getFinancialInsights('user-1');

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe('alert');
      expect(global.fetch).toHaveBeenCalledWith(
        expect.objectContaining({ href: expect.stringContaining('userId=user-1') }),
        expect.not.objectContaining({ method: 'POST' }),
      );
    });

    it('retorna array vazio quando resposta não é ok', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 503,
      });

      const result = await client.getFinancialInsights('user-1');

      expect(result).toEqual([]);
    });
  });

  describe('tratamento de erros não-Error e status não-OK', () => {
    it('generateFinancialInsights retorna vazio quando status não-OK', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 502 });
      expect(await client.generateFinancialInsights('user-1', {})).toEqual([]);
    });

    it('categorize lida com rejeição que não é Error (String(err))', async () => {
      (global.fetch as jest.Mock).mockRejectedValue('falha textual');
      const results = await client.categorize('user-1', sampleTransactions, sampleCategories);
      expect(results[0].categoryName).toBe('Outros');
    });

    it('extractTransactions lida com rejeição que não é Error', async () => {
      (global.fetch as jest.Mock).mockRejectedValue('falha textual');
      expect(await client.extractTransactions('user-1', 't')).toEqual([]);
    });

    it('generateFinancialInsights lida com rejeição que não é Error', async () => {
      (global.fetch as jest.Mock).mockRejectedValue('falha textual');
      expect(await client.generateFinancialInsights('user-1', {})).toEqual([]);
    });

    it('getFinancialInsights lida com rejeição que não é Error', async () => {
      (global.fetch as jest.Mock).mockRejectedValue('falha textual');
      expect(await client.getFinancialInsights('user-1')).toEqual([]);
    });
  });
});
