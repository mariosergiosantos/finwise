import { TransactionAIService, ExtractedTransaction, ExistingCategory } from './transactions.ai.service';
import { aiAdapter } from '../../lib/ai-adapter';
import { prisma } from '../../lib/prisma';
import { setLogger } from '../../lib/logger-instance';

jest.mock('../../lib/ai-adapter', () => ({
  aiAdapter: {
    generate: jest.fn(),
  },
}));

jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    companyIntelligence: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn(),
    },
    transactionCache: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
      upsert: jest.fn().mockResolvedValue({}),
    },
  },
}));

describe('TransactionAIService', () => {
  let service: TransactionAIService;
  const flushMicrotasks = () => new Promise(resolve => setImmediate(resolve));

  beforeAll(() => {
    const dummyLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      child: jest.fn().mockReturnThis(),
    };
    setLogger(dummyLogger as any);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TransactionAIService();
  });

  describe('extractTransactionsFromText', () => {
    it('should extract transactions correctly when AI returns valid JSON array', async () => {
      const mockAiResponse = `
        Aqui está a extração:
        [
          {
            "description": "UBER EATS",
            "amount": -45.50,
            "date": "2026-05-10"
          }
        ]
      `;
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: mockAiResponse, provider: 'gemini' });

      const result = await service.extractTransactionsFromText('extrato bruto');
      
      expect(result).toHaveLength(1);
      expect(result[0].description).toBe('UBER EATS');
      expect(result[0].amount).toBe(-45.5);
    });

    it('should return an empty array if AI does not return a JSON array', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: 'Não encontrei transações', provider: 'gemini' });
      
      const result = await service.extractTransactionsFromText('extrato ruim');
      
      expect(result).toEqual([]);
    });

    it('should return an empty array if AI generation throws an error', async () => {
      (aiAdapter.generate as jest.Mock).mockRejectedValueOnce(new Error('AI failure'));
      
      const result = await service.extractTransactionsFromText('extrato ruim');
      
      expect(result).toEqual([]);
    });

    it('should return an empty array when the AI payload shape is invalid', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({
        text: '[{"description":"","amount":"abc"}]',
        provider: 'gemini',
      });

      const result = await service.extractTransactionsFromText('extrato inconsistente');

      expect(result).toEqual([]);
    });
  });

  describe('findHistoricalMatch', () => {
    it('should return null if input is empty after normalization', async () => {
      const match = await service.findHistoricalMatch('user-1', '!@#*()');
      expect(match).toBeNull();
    });

    it('should query with contains and return a match', async () => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
        category: { name: 'Transporte' },
        subCategory: { name: 'App Ride' },
      });

      const match = await service.findHistoricalMatch('user-1', 'Uber *São Paulo');
      
      expect(prisma.transaction.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            description: expect.objectContaining({ contains: 'UBER SO PAULO' })
          })
        })
      );
      expect(match).toEqual({
        categoryName: 'Transporte',
        subCategoryName: 'App Ride',
        confidence: 1.0
      });
    });

    it('should return null if db returns empty data', async () => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(null);
      const match = await service.findHistoricalMatch('user-1', 'Uber');
      expect(match).toBeNull();
    });

    it('should return null when data exists but category is empty', async () => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ category: null, subCategory: null });
      const match = await service.findHistoricalMatch('user-1', 'Estabelecimento');
      expect(match).toBeNull();
    });
  });

  describe('categorizeTransaction', () => {
    const mockCategories: ExistingCategory[] = [
      { id: '1', name: 'Alimentação', parent_id: null },
      { id: '2', name: 'Restaurante', parent_id: '1' },
    ];

    it('should sanitize input and ask AI to categorize', async () => {
      const mockJson = `{
        "categoryId": "1",
        "categoryName": "Alimentação",
        "subCategoryId": "2",
        "subCategoryName": "Restaurante",
        "confidence": 0.95
      }`;
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: mockJson, provider: 'gemini' });

      const rawDescription = '123.456.789-00 Bobs Burger mari@email.com';
      const result = await service.categorizeTransaction(rawDescription, -5000, mockCategories);
      
      expect(aiAdapter.generate).toHaveBeenCalledWith(
        expect.stringContaining('[CPF] Bobs Burger [EMAIL]'),
        expect.anything()
      );

      expect(result).toEqual({
        categoryName: 'Alimentação',
        categoryId: '1',
        subCategoryName: 'Restaurante',
        subCategoryId: '2',
        confidence: 0.95,
        source: 'ai_generated',
      });
    });

    it('should default to Outros if AI fails or returns invalid json', async () => {
      (aiAdapter.generate as jest.Mock).mockRejectedValueOnce(new Error('AI failed'));

      const result = await service.categorizeTransaction('Bobs', -5000, mockCategories);

      expect(result).toEqual({
        categoryName: 'Outros',
        subCategoryName: 'Outros/Não Classificado',
        confidence: 0,
        source: 'ai_generated',
      });
    });

    it('should use cached company intelligence when confidence is low', async () => {
      const lowConfidenceJson = `{ "categoryName": "Outros", "subCategoryName": "Geral", "confidence": 0.3 }`;
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: lowConfidenceJson, provider: 'gemini' });

      const cachedIntel = { category: 'Alimentação', subCategory: 'Restaurante', confidence: 0.95 };
      (prisma.companyIntelligence.findUnique as jest.Mock).mockResolvedValueOnce(cachedIntel);

      const result = await service.categorizeTransaction('McDonalds', -3000, mockCategories);

      expect(prisma.companyIntelligence.findUnique).toHaveBeenCalled();
      expect(result.categoryName).toBe('Alimentação');
      expect(result.confidence).toBe(0.95);
    });

    it('should trigger CNAE fallback and save to cache when company info is found', async () => {
      const lowConfidenceJson = `{ "categoryName": "Outros", "subCategoryName": "Geral", "confidence": 0.2 }`;
      const highConfidenceJson = `{ "categoryName": "Alimentação", "subCategoryName": "Restaurante", "confidence": 0.92 }`;
      const companyJson = `{ "nome": "MC Donalds", "cnpj": "12345678000100", "cnae": "56.11-2-01 - Restaurantes" }`;

      (aiAdapter.generate as jest.Mock)
        .mockResolvedValueOnce({ text: lowConfidenceJson, provider: 'gemini' }) // direct categorization
        .mockResolvedValueOnce({ text: companyJson, provider: 'gemini' })       // getCompanyCnaeInfo
        .mockResolvedValueOnce({ text: highConfidenceJson, provider: 'gemini' }); // mapCnaeToCategory

      (prisma.companyIntelligence.findUnique as jest.Mock).mockResolvedValueOnce(null);
      (prisma.companyIntelligence.upsert as jest.Mock).mockResolvedValueOnce({});

      const result = await service.categorizeTransaction('MC Donalds 1234', -3000, mockCategories);

      expect(prisma.companyIntelligence.upsert).toHaveBeenCalled();
      expect(result.categoryName).toBe('Alimentação');
    });

    it('should handle parseAIResponse throwing on invalid JSON', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: 'texto sem json algum aqui', provider: 'gemini' });
      (prisma.companyIntelligence.findUnique as jest.Mock).mockResolvedValueOnce(null);

      const result = await service.categorizeTransaction('MercadoLivre', -2000, mockCategories);

      expect(result.categoryName).toBe('Outros');
    });

    it('should use direct result when companyInfo.cnae is absent', async () => {
      // Low confidence triggers CNAE fallback, no cached intel
      const lowConfidenceJson = `{ "categoryName": "Outros", "subCategoryName": "Geral", "confidence": 0.3 }`;
      // getCompanyCnaeInfo returns info without cnae field
      const companyInfoNoChae = `{ "nome": "SomeCompany", "cnpj": "123" }`;

      (aiAdapter.generate as jest.Mock)
        .mockResolvedValueOnce({ text: lowConfidenceJson, provider: 'gemini' }) // tryDirect
        .mockResolvedValueOnce({ text: companyInfoNoChae, provider: 'gemini' }); // getCompanyCnaeInfo

      (prisma.companyIntelligence.findUnique as jest.Mock).mockResolvedValueOnce(null);

      const result = await service.categorizeTransaction('SomeCompany', -500, mockCategories);

      // No cnae => no fallback improvement => keeps initial low-confidence result
      expect(result.categoryName).toBe('Outros');
      expect(result.confidence).toBe(0.3);
    });

    it('should keep initial result when cnaeResult confidence is not better', async () => {
      // Low initial confidence but CNAE result is also low
      const lowConfidenceJson = `{ "categoryName": "Outros", "subCategoryName": "Geral", "confidence": 0.5 }`;
      const companyJson = `{ "nome": "SomeBiz", "cnpj": "99887766000100", "cnae": "47.11-3-02 - Varejo" }`;
      const lowerCnaeJson = `{ "categoryName": "Compras", "subCategoryName": "Geral", "confidence": 0.3 }`;

      (aiAdapter.generate as jest.Mock)
        .mockResolvedValueOnce({ text: lowConfidenceJson, provider: 'gemini' })
        .mockResolvedValueOnce({ text: companyJson, provider: 'gemini' })
        .mockResolvedValueOnce({ text: lowerCnaeJson, provider: 'gemini' });

      (prisma.companyIntelligence.findUnique as jest.Mock).mockResolvedValueOnce(null);

      const result = await service.categorizeTransaction('SomeBiz', -1000, mockCategories);

      // cnae confidence (0.3) <= initial (0.5) => no upsert => keeps initial
      expect(result.confidence).toBe(0.5);
      expect(prisma.companyIntelligence.upsert).not.toHaveBeenCalled();
    });

    it('should handle fallback error gracefully (line 386) when prisma throws', async () => {
      const lowConfidenceJson = `{ "categoryName": "Outros", "subCategoryName": "Geral", "confidence": 0.2 }`;

      (aiAdapter.generate as jest.Mock)
        .mockResolvedValueOnce({ text: lowConfidenceJson, provider: 'gemini' }); // tryDirect

      // Make prisma.companyIntelligence.findUnique THROW (not just return null)
      // This throws inside the outer try block, triggering the catch on line 385-388
      (prisma.companyIntelligence.findUnique as jest.Mock).mockRejectedValueOnce(new Error('DB error in fallback'));

      const result = await service.categorizeTransaction('CrashCompany', -999, mockCategories);

      // Fallback error caught -> keeps initial result
      expect(result.categoryName).toBe('Outros');
      expect(result.confidence).toBe(0.2);
    });

    it('should handle mapCnaeToCategory catch (line 535) when AI throws inside mapCnae', async () => {
      // Trigger CNAE fallback: low confidence, no cache, company info found with cnae
      const lowConfidenceJson = `{ "categoryName": "Outros", "subCategoryName": "Geral", "confidence": 0.2 }`;
      const companyJson = `{ "nome": "TestCo", "cnpj": "12345678000100", "cnae": "47.11-3 - Varejo" }`;

      (aiAdapter.generate as jest.Mock)
        .mockResolvedValueOnce({ text: lowConfidenceJson, provider: 'gemini' }) // tryDirect
        .mockResolvedValueOnce({ text: companyJson, provider: 'gemini' })       // getCompanyCnaeInfo
        .mockRejectedValueOnce(new Error('mapCnae AI error'));                  // mapCnaeToCategory AI throws

      (prisma.companyIntelligence.findUnique as jest.Mock).mockResolvedValueOnce(null);

      const result = await service.categorizeTransaction('TestCo', -1000, mockCategories);

      // mapCnaeToCategory catch returns Outros with confidence 0
      // 0 is not > 0.2 (initial confidence), so result keeps initial
      expect(result.categoryName).toBe('Outros');
      expect(result.confidence).toBe(0.2);
    });

    it.skip('should return an exact transaction cache match with resolved ids', async () => {
      (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValueOnce({
        id: 'cache-1',
        category: 'AlimentaÃ§Ã£o',
        subCategory: 'Restaurante',
        confidence: 0.93,
      });
      (prisma.transactionCache.findFirst as jest.Mock).mockResolvedValueOnce(null);

      const result = await service.categorizeTransaction('McDonalds Centro', -3000, mockCategories);

      expect(aiAdapter.generate).not.toHaveBeenCalled();
      expect(result).toEqual({
        categoryName: 'AlimentaÃ§Ã£o',
        categoryId: '1',
        subCategoryName: 'Restaurante',
        subCategoryId: '2',
        confidence: 0.93,
        source: 'exact_match',
      });
    });

    it.skip('should return a similar transaction cache match with discounted confidence', async () => {
      (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValueOnce(null);
      (prisma.transactionCache.findFirst as jest.Mock).mockResolvedValueOnce({
        id: 'cache-2',
        category: 'AlimentaÃ§Ã£o',
        subCategory: 'Restaurante',
        confidence: 0.95,
      });

      const result = await service.categorizeTransaction('McDonalds Paulista', -3000, mockCategories);

      expect(aiAdapter.generate).not.toHaveBeenCalled();
      expect(result).toEqual({
        categoryName: 'AlimentaÃ§Ã£o',
        categoryId: '1',
        subCategoryName: 'Restaurante',
        subCategoryId: '2',
        confidence: 0.855,
        source: 'similar_match',
      });
    });

    it.skip('should keep the categorization result when saving to TransactionCache fails', async () => {
      const mockJson = `{
        "categoryId": "1",
        "categoryName": "AlimentaÃ§Ã£o",
        "subCategoryId": "2",
        "subCategoryName": "Restaurante",
        "confidence": 0.91
      }`;
      (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValueOnce(null);
      (prisma.transactionCache.findFirst as jest.Mock).mockResolvedValueOnce(null);
      (prisma.transactionCache.upsert as jest.Mock).mockRejectedValueOnce(new Error('cache write failed'));
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: mockJson, provider: 'gemini' });

      const result = await service.categorizeTransaction('Padaria do Bairro', -1500, mockCategories);
      await flushMicrotasks();

      expect(result.categoryName).toBe('AlimentaÃ§Ã£o');
      expect(result.source).toBe('ai_generated');
    });

    it.skip('should return cached company intelligence even if transaction cache persistence fails', async () => {
      const lowConfidenceJson = `{ "categoryName": "Outros", "subCategoryName": "Geral", "confidence": 0.3 }`;
      (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValueOnce(null);
      (prisma.transactionCache.findFirst as jest.Mock).mockResolvedValueOnce(null);
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: lowConfidenceJson, provider: 'gemini' });
      (prisma.companyIntelligence.findUnique as jest.Mock).mockResolvedValueOnce({
        category: 'AlimentaÃ§Ã£o',
        subCategory: 'Restaurante',
        confidence: 0.95,
      });
      (prisma.transactionCache.upsert as jest.Mock).mockRejectedValueOnce(new Error('cache write failed'));

      const result = await service.categorizeTransaction('Habibs', -2200, mockCategories);
      await flushMicrotasks();

      expect(result).toEqual({
        categoryName: 'AlimentaÃ§Ã£o',
        categoryId: '1',
        subCategoryName: 'Restaurante',
        subCategoryId: '2',
        confidence: 0.95,
        source: 'ai_generated',
      });
    });
  });

  describe('categorizeTransactionsBatch', () => {
    const mockCategories: ExistingCategory[] = [
      { id: 'cat-1', name: 'Saúde', parent_id: null },
      { id: 'sub-1', name: 'Farmácia', parent_id: 'cat-1' },
    ];

    it('should classify batch using history, cache, and AI', async () => {
      const transactions: ExtractedTransaction[] = [
        { description: 'Droga Raia', amount: -50.00 }, // Will hit Database History
        { description: 'Ifood', amount: -100.00 }, // Will hit AI
        { description: 'Ifood', amount: -60.00 },  // Will hit Batch Cache
      ];

      // Historico simulado
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
        { description: 'Droga Raia', category: { name: 'Saúde' }, subCategory: { name: 'Farmácia' } },
      ]);

      // Prompt em lote de IA retorna array com classificação do Ifood
      const mockBatchJson = `[
        {
          "index": 0,
          "categoryId": null,
          "categoryName": "Alimentação",
          "subCategoryId": null,
          "subCategoryName": "Delivery",
          "confidence": 0.9
        }
      ]`;
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: mockBatchJson, provider: 'ollama' });

      const results = await service.categorizeTransactionsBatch(transactions, 'user-1', null, mockCategories);

      expect(results).toHaveLength(3);

      // Droga Raia - from Database
      expect(results[0].categoryName).toBe('Saúde');
      expect(results[0].categoryId).toBe('cat-1'); 
      expect(results[0].subCategoryId).toBe('sub-1');

      // Ifood #1 - from AI
      expect(results[1].categoryName).toBe('Alimentação');
      
      // Ifood #2 - from Batch Cache
      expect(results[2].categoryName).toBe('Alimentação');
      
      expect(aiAdapter.generate).toHaveBeenCalledTimes(1);
    });
  });
});
