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
      upsert: jest.fn(),
    },
  },
}));

describe('TransactionAIService', () => {
  let service: TransactionAIService;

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
  });

  describe('findHistoricalMatch', () => {
    it('should return null if input is empty after normalization', async () => {
      const match = await service.findHistoricalMatch('user-1', '!@#*()');
      expect(match).toBeNull();
    });

    it('should query with contains and return a match', async () => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
        category: 'Transporte',
        subCategory: 'App Ride'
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
      });
    });

    it('should default to Outros if AI fails or returns invalid json', async () => {
      (aiAdapter.generate as jest.Mock).mockRejectedValueOnce(new Error('AI failed'));

      const result = await service.categorizeTransaction('Bobs', -5000, mockCategories);

      expect(result).toEqual({
        categoryName: 'Outros',
        subCategoryName: 'Outros/Não Classificado',
        confidence: 0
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
        { description: 'Droga Raia', category: 'Saúde', subCategory: 'Farmácia' }
      ]);

      // IA chamada para Ifood
      const mockJson = `{
        "categoryId": null,
        "categoryName": "Alimentação",
        "subCategoryId": null,
        "subCategoryName": "Delivery",
        "confidence": 0.9
      }`;
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: mockJson, provider: 'ollama' });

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
