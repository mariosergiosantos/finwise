jest.mock('../../lib/prisma', () => ({
  prisma: {
    transactionCache: { findUnique: jest.fn(), findFirst: jest.fn(), upsert: jest.fn(), update: jest.fn() },
    companyIntelligence: { findUnique: jest.fn(), findMany: jest.fn(), upsert: jest.fn() },
  },
}));

jest.mock('../../lib/ai-adapter', () => ({ aiAdapter: { generate: jest.fn() } }));

jest.mock('../../lib/transaction-cache.service', () => ({
  transactionCacheService: {
    generateHash: jest.fn((d: string) => `hash:${d}`),
    getExact: jest.fn(),
    getSimilar: jest.fn(),
    save: jest.fn(),
  },
}));

import { aiAdapter } from '../../lib/ai-adapter';
import { prisma } from '../../lib/prisma';
import { transactionCacheService } from '../../lib/transaction-cache.service';
import { CategorizationService } from './categorization.service';

const service = new CategorizationService();
const priv = service as any;

const sampleCategories = [
  { id: 'cat-alimentacao', name: 'Alimentação', parent_id: null },
  { id: 'sub-restaurantes', name: 'Restaurantes', parent_id: 'cat-alimentacao' },
  { id: 'cat-outros', name: 'Outros', parent_id: null },
  { id: 'sub-outros-nc', name: 'Outros/Não Classificado', parent_id: 'cat-outros' },
];

beforeEach(() => {
  jest.resetAllMocks();
  (transactionCacheService.getExact as jest.Mock).mockResolvedValue(null);
  (transactionCacheService.getSimilar as jest.Mock).mockResolvedValue(null);
  (transactionCacheService.save as jest.Mock).mockResolvedValue(undefined);
  (transactionCacheService.generateHash as jest.Mock).mockImplementation((d: string) => `hash:${d}`);
  (prisma.companyIntelligence.findUnique as jest.Mock).mockResolvedValue(null);
  (prisma.companyIntelligence.findMany as jest.Mock).mockResolvedValue([]);
});

describe('buildCategoryMaps - fallbackSubCategory via primeiro filho', () => {
  it('usa o primeiro filho de Outros quando não há "Outros/Não Classificado"', () => {
    const maps = service.buildCategoryMaps([
      { id: 'cat-outros', name: 'Outros', parent_id: null },
      { id: 'sub-x', name: 'Generico', parent_id: 'cat-outros' },
    ]);
    expect(maps.fallbackSubCategory?.id).toBe('sub-x');
  });
});

describe('ensureValidCategoryPair - fallback', () => {
  it('aplica categoria/subcategoria de fallback quando não resolve', () => {
    const maps = service.buildCategoryMaps(sampleCategories);
    const result = priv.ensureValidCategoryPair({ categoryName: 'Inexistente', subCategoryName: 'Nada', confidence: 0.5 }, maps);
    expect(result.categoryId).toBe('cat-outros');
    expect(result.subCategoryId).toBe('sub-outros-nc');
  });

  it('mantém subCategoryName padrão quando ausente e sem fallback', () => {
    const maps = service.buildCategoryMaps([{ id: 'c1', name: 'X', parent_id: null }]);
    const result = priv.ensureValidCategoryPair({ categoryName: 'X', confidence: 0.5 }, maps);
    expect(result.subCategoryName).toBe('Outros/Não Classificado');
  });
});

describe('parseAIResponse', () => {
  it('lança erro quando resposta não contém JSON', () => {
    expect(() => priv.parseAIResponse('sem json aqui')).toThrow('nao JSON');
  });
});

describe('getCompanyCnaeInfo', () => {
  it('retorna null quando IA responde "null"', async () => {
    (aiAdapter.generate as jest.Mock).mockResolvedValue({ text: 'null', provider: 'gemini', durationMs: 1 });
    expect(await priv.getCompanyCnaeInfo('EMP')).toBeNull();
  });

  it('retorna dados quando JSON válido', async () => {
    (aiAdapter.generate as jest.Mock).mockResolvedValue({ text: '{"nome":"Empresa","cnpj":"123","cnae":"47.1 - Comercio"}', provider: 'gemini', durationMs: 1 });
    expect(await priv.getCompanyCnaeInfo('EMP')).toMatchObject({ nome: 'Empresa', cnae: '47.1 - Comercio' });
  });

  it('retorna null quando não há objeto JSON', async () => {
    (aiAdapter.generate as jest.Mock).mockResolvedValue({ text: 'texto solto', provider: 'gemini', durationMs: 1 });
    expect(await priv.getCompanyCnaeInfo('EMP')).toBeNull();
  });

  it('retorna null quando schema inválido', async () => {
    (aiAdapter.generate as jest.Mock).mockResolvedValue({ text: '{"foo":1}', provider: 'gemini', durationMs: 1 });
    expect(await priv.getCompanyCnaeInfo('EMP')).toBeNull();
  });

  it('retorna null quando IA lança erro', async () => {
    (aiAdapter.generate as jest.Mock).mockRejectedValue(new Error('fail'));
    expect(await priv.getCompanyCnaeInfo('EMP')).toBeNull();
  });
});

describe('mapCnaeToCategory', () => {
  it('mapeia categoria e subcategoria por nome e preenche ids', async () => {
    (aiAdapter.generate as jest.Mock).mockResolvedValue({
      text: JSON.stringify({ categoryName: 'Alimentação', subCategoryName: 'Restaurantes', confidence: 0.8 }),
      provider: 'gemini', durationMs: 1,
    });
    const result = await priv.mapCnaeToCategory({ nome: 'X', cnpj: '1', cnae: '47.1' }, sampleCategories);
    expect(result.categoryId).toBe('cat-alimentacao');
    expect(result.subCategoryId).toBe('sub-restaurantes');
  });

  it('retorna fallback Outros quando IA falha', async () => {
    (aiAdapter.generate as jest.Mock).mockRejectedValue(new Error('fail'));
    const result = await priv.mapCnaeToCategory({ nome: 'X', cnpj: '1', cnae: '47.1' }, sampleCategories);
    expect(result.categoryName).toBe('Outros');
  });
});

describe('categorizeTransaction - fallback CNAE com upsert', () => {
  it('usa CNAE e persiste CompanyIntelligence quando melhora a confiança', async () => {
    (aiAdapter.generate as jest.Mock)
      .mockResolvedValueOnce({ text: JSON.stringify({ categoryName: 'Outros', subCategoryName: 'Outros/Não Classificado', confidence: 0.2 }), provider: 'gemini', durationMs: 1 })
      .mockResolvedValueOnce({ text: JSON.stringify({ nome: 'Empresa', cnpj: '123', cnae: '56.1 - Restaurantes' }), provider: 'gemini', durationMs: 1 })
      .mockResolvedValueOnce({ text: JSON.stringify({ categoryName: 'Alimentação', subCategoryName: 'Restaurantes', confidence: 0.9 }), provider: 'gemini', durationMs: 1 });
    (prisma.companyIntelligence.upsert as jest.Mock).mockResolvedValue({});

    const result = await service.categorizeTransaction('EMPRESA NOVA', 5000, sampleCategories);

    expect(prisma.companyIntelligence.upsert).toHaveBeenCalled();
    expect(result.categoryName).toBe('Alimentação');
  });

  it('loga e continua quando o fallback CNAE lança erro', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    (aiAdapter.generate as jest.Mock)
      .mockResolvedValueOnce({ text: JSON.stringify({ categoryName: 'Outros', subCategoryName: 'Outros/Não Classificado', confidence: 0.1 }), provider: 'gemini', durationMs: 1 });
    (prisma.companyIntelligence.findUnique as jest.Mock).mockRejectedValue(new Error('db down'));

    const result = await service.categorizeTransaction('EMPRESA Y', 100, sampleCategories);
    expect(spy).toHaveBeenCalled();
    expect(result.source).toBe('ai_generated');
    spy.mockRestore();
  });
});

describe('categorizeTransactionsBatch - falha do batch cai para individual', () => {
  it('quando o prompt em lote falha, usa categorização individual', async () => {
    (aiAdapter.generate as jest.Mock)
      .mockRejectedValueOnce(new Error('batch failed'))
      .mockResolvedValue({ text: JSON.stringify({ categoryName: 'Alimentação', subCategoryName: 'Restaurantes', confidence: 0.9 }), provider: 'gemini', durationMs: 1 });

    const results = await service.categorizeTransactionsBatch([{ description: 'LUGAR NOVO', amount: -1000 }], 'user-1', sampleCategories);

    expect(results).toHaveLength(1);
    expect(results[0].categoryName).toBe('Alimentação');
    expect((aiAdapter.generate as jest.Mock).mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
