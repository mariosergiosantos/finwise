jest.mock('../../lib/prisma', () => ({
  prisma: {
    transactionCache: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      deleteMany: jest.fn(),
    },
    companyIntelligence: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
  },
}));

jest.mock('../../lib/ai-adapter', () => ({
  aiAdapter: {
    generate: jest.fn(),
  },
}));

jest.mock('../../lib/transaction-cache.service', () => ({
  transactionCacheService: {
    generateHash: jest.fn((desc: string) => `hash:${desc}`),
    getExact: jest.fn(),
    getSimilar: jest.fn(),
    save: jest.fn(),
    getStats: jest.fn(),
    cleanup: jest.fn(),
  },
}));

import { aiAdapter } from '../../lib/ai-adapter';
import { prisma } from '../../lib/prisma';
import { transactionCacheService } from '../../lib/transaction-cache.service';
import { CategorizationService } from './categorization.service';

const service = new CategorizationService();

const sampleCategories = [
  { id: 'cat-alimentacao', name: 'Alimentação', parent_id: null },
  { id: 'sub-restaurantes', name: 'Restaurantes', parent_id: 'cat-alimentacao' },
  { id: 'cat-outros', name: 'Outros', parent_id: null },
  { id: 'sub-outros-nc', name: 'Outros/Não Classificado', parent_id: 'cat-outros' },
];

describe('CategorizationService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (transactionCacheService.getExact as jest.Mock).mockResolvedValue(null);
    (transactionCacheService.getSimilar as jest.Mock).mockResolvedValue(null);
    (transactionCacheService.save as jest.Mock).mockResolvedValue(undefined);
    (prisma.companyIntelligence.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.companyIntelligence.findMany as jest.Mock).mockResolvedValue([]);
  });

  describe('sanitizeData', () => {
    it('mascara CPF na descrição', () => {
      expect(service.sanitizeData('Pix para 123.456.789-01')).toBe('Pix para [CPF]');
    });

    it('mascara CNPJ na descrição', () => {
      expect(service.sanitizeData('Pagamento 12.345.678/0001-90')).toBe('Pagamento [CNPJ]');
    });

    it('mascara email na descrição', () => {
      expect(service.sanitizeData('Transferencia para user@example.com')).toBe('Transferencia para [EMAIL]');
    });

    it('remove sufixo de data mm/dd', () => {
      expect(service.sanitizeData('PADARIA PAORAO 12/05')).toBe('PADARIA PAORAO');
    });
  });

  describe('buildCategoryMaps', () => {
    it('constrói mapas com categoria pai e subcategoria', () => {
      const maps = service.buildCategoryMaps(sampleCategories);
      expect(maps.byId.has('cat-alimentacao')).toBe(true);
      // normalizeCategoryName remove acentos e converte para minúsculas
      expect(maps.mainCatByName.has('alimentacao')).toBe(true);
      expect(maps.subCatByKey.has('restaurantes::cat-alimentacao')).toBe(true);
    });

    it('identifica categoria e subcategoria de fallback', () => {
      const maps = service.buildCategoryMaps(sampleCategories);
      expect(maps.fallbackCategory?.id).toBe('cat-outros');
      expect(maps.fallbackSubCategory?.id).toBe('sub-outros-nc');
    });
  });

  describe('categorizeTransaction', () => {
    it('retorna hit exato do cache quando disponível', async () => {
      (transactionCacheService.getExact as jest.Mock).mockResolvedValue({
        id: 'cache-1',
        category: 'Alimentação',
        subCategory: 'Restaurantes',
        confidence: 0.95,
      });

      const result = await service.categorizeTransaction('PADARIA PAORAO', 2500, 'user-1', sampleCategories);

      expect(result.categoryName).toBe('Alimentação');
      expect(result.subCategoryName).toBe('Restaurantes');
      expect(result.confidence).toBe(0.95);
      expect(result.source).toBe('exact_match');
      expect(aiAdapter.generate).not.toHaveBeenCalled();
      expect((transactionCacheService.getExact as jest.Mock).mock.calls[0][1]).toBe('user-1');
    });

    it('retorna hit similar com confidence reduzida', async () => {
      (transactionCacheService.getSimilar as jest.Mock).mockResolvedValue({
        id: 'cache-2',
        category: 'Alimentação',
        subCategory: 'Restaurantes',
        confidence: 0.9,
      });

      const result = await service.categorizeTransaction('PADARIA NOVA', 1500, 'user-1', sampleCategories);

      expect(result.source).toBe('similar_match');
      expect(result.confidence).toBeLessThan(0.9);
      expect(transactionCacheService.getSimilar).toHaveBeenCalledWith(expect.any(String), 'user-1');
    });

    it('chama IA quando cache não tem resultado', async () => {
      const mockAIResponse = JSON.stringify({
        categoryId: 'cat-alimentacao',
        categoryName: 'Alimentação',
        subCategoryId: 'sub-restaurantes',
        subCategoryName: 'Restaurantes',
        confidence: 0.87,
      });

      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: mockAIResponse,
        provider: 'gemini',
        durationMs: 350,
      });

      const result = await service.categorizeTransaction('RESTAURANTE SABOR', 3500, 'user-1', sampleCategories);

      expect(result.categoryName).toBe('Alimentação');
      expect(result.source).toBe('ai_generated');
      expect(aiAdapter.generate).toHaveBeenCalledTimes(1);
      const saveCall = (transactionCacheService.save as jest.Mock).mock.calls[0];
      expect(saveCall.slice(2)).toEqual(['Alimentação', 'Restaurantes', 0.87, 'user-1']);
    });

    it('usa inteligência de empresa em cache quando IA retorna baixa confiança', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({
        text: JSON.stringify({
          categoryName: 'Outros',
          subCategoryName: 'Outros/Não Classificado',
          confidence: 0.3,
        }),
        provider: 'gemini',
        durationMs: 300,
      });

      (prisma.companyIntelligence.findUnique as jest.Mock).mockResolvedValue({
        rawDescription: 'EMPRESA X',
        companyName: 'Empresa X',
        cnpj: '',
        cnae: '47.12-1',
        category: 'Alimentação',
        subCategory: 'Restaurantes',
        confidence: 0.92,
      });

      const result = await service.categorizeTransaction('EMPRESA X', 2000, 'user-1', sampleCategories);

      expect(result.categoryName).toBe('Alimentação');
      expect(result.confidence).toBeCloseTo(0.92);
      expect(prisma.companyIntelligence.findUnique).toHaveBeenCalledWith({
        where: { userId_rawDescription: { userId: 'user-1', rawDescription: 'EMPRESA X' } },
      });
    });

    it('retorna fallback Outros/Não Classificado quando IA falha', async () => {
      (aiAdapter.generate as jest.Mock).mockRejectedValue(new Error('All providers failed'));

      const result = await service.categorizeTransaction('DESCONHECIDO', 100, 'user-1', sampleCategories);

      expect(result.categoryName).toBe('Outros');
      expect(result.subCategoryName).toBe('Outros/Não Classificado');
      expect(result.confidence).toBe(0);
    });
  });

  describe('categorizeTransactionsBatch', () => {
    it('processa múltiplas transações e retorna results com tipo inferido', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: JSON.stringify([
          { index: 0, categoryId: 'cat-alimentacao', categoryName: 'Alimentação', subCategoryId: 'sub-restaurantes', subCategoryName: 'Restaurantes', confidence: 0.9 },
        ]),
        provider: 'gemini',
        durationMs: 400,
      });

      const transactions = [
        { description: 'RESTAURANTE BOM', amount: -5000 },
      ];

      const results = await service.categorizeTransactionsBatch(transactions, 'user-1', sampleCategories);

      expect(results).toHaveLength(1);
      expect(results[0].categoryName).toBe('Alimentação');
      expect(results[0].type).toBe('expense');
    });

    it('usa cache de inteligência pre-carregada para evitar chamadas à IA', async () => {
      (prisma.companyIntelligence.findMany as jest.Mock).mockResolvedValue([
        {
          rawDescription: 'RESTAURANTE BOM',
          category: 'Alimentação',
          subCategory: 'Restaurantes',
          confidence: 0.88,
        },
      ]);

      const transactions = [
        { description: 'RESTAURANTE BOM', amount: -3000 },
      ];

      const results = await service.categorizeTransactionsBatch(transactions, 'user-1', sampleCategories);

      expect(results[0].categoryName).toBe('Alimentação');
      expect(aiAdapter.generate).not.toHaveBeenCalled();
      expect(prisma.companyIntelligence.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', rawDescription: { in: ['RESTAURANTE BOM'] } },
      });
    });

    it('não usa a CompanyIntelligence de outro usuário — a busca é escopada por userId (achado 8)', async () => {
      // A CompanyIntelligence só existe para 'user-A'; 'user-B' não deve reutilizá-la.
      (prisma.companyIntelligence.findMany as jest.Mock).mockImplementation(({ where }: any) => {
        if (where.userId !== 'user-A') return Promise.resolve([]);
        return Promise.resolve([
          { rawDescription: 'LOJA COMPARTILHADA', category: 'Alimentação', subCategory: 'Restaurantes', confidence: 0.9 },
        ]);
      });
      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: JSON.stringify([{ index: 0, categoryName: 'Lazer', subCategoryName: 'Viagem', confidence: 0.8 }]),
        provider: 'gemini',
        durationMs: 1,
      });

      const transactions = [{ description: 'LOJA COMPARTILHADA', amount: -1000 }];

      const resultA = await service.categorizeTransactionsBatch(transactions, 'user-A', sampleCategories);
      expect(resultA[0].categoryName).toBe('Alimentação');
      expect(aiAdapter.generate).not.toHaveBeenCalled();

      const resultB = await service.categorizeTransactionsBatch(transactions, 'user-B', sampleCategories);
      expect(aiAdapter.generate).toHaveBeenCalledTimes(1);
      expect(resultB[0].categoryName).not.toBe('Alimentação');
    });

    it('deduplica descrições iguais usando batch cache', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: JSON.stringify([
          { index: 0, categoryId: 'cat-alimentacao', categoryName: 'Alimentação', subCategoryId: 'sub-restaurantes', subCategoryName: 'Restaurantes', confidence: 0.85 },
        ]),
        provider: 'gemini',
        durationMs: 400,
      });

      const transactions = [
        { description: 'PADARIA X', amount: -1000 },
        { description: 'PADARIA X', amount: -2000 },
      ];

      const results = await service.categorizeTransactionsBatch(transactions, 'user-1', sampleCategories);

      expect(results).toHaveLength(2);
      // Apenas 1 chamada à IA (batch), a segunda reutiliza o batchCache
      expect(aiAdapter.generate).toHaveBeenCalledTimes(1);
    });
  });

  describe('extractTransactionsFromText', () => {
    it('extrai transações de texto de extrato', async () => {
      const mockResponse = JSON.stringify([
        { description: 'PADARIA PAORAO', amount: -2500, date: '2026-05-10' },
        { description: 'SALARIO', amount: 500000, date: '2026-05-01' },
      ]);

      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: mockResponse,
        provider: 'gemini',
        durationMs: 500,
      });

      const result = await service.extractTransactionsFromText('Extrato do mês...');

      expect(result).toHaveLength(2);
      expect(result[0].description).toBe('PADARIA PAORAO');
      expect(result[0].amount).toBe(-2500);
      expect(result[1].amount).toBe(500000);
    });

    it('retorna array vazio quando IA falha', async () => {
      (aiAdapter.generate as jest.Mock).mockRejectedValue(new Error('Provider error'));

      const result = await service.extractTransactionsFromText('texto inválido');

      expect(result).toEqual([]);
    });

    it('retorna array vazio quando resposta não contém JSON válido', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: 'Não consigo processar esse texto.',
        provider: 'gemini',
        durationMs: 200,
      });

      const result = await service.extractTransactionsFromText('texto qualquer');

      expect(result).toEqual([]);
    });
  });
});
