jest.mock('../../lib/ai-adapter', () => ({
  aiAdapter: { generate: jest.fn() },
}));

jest.mock('../../lib/transaction-cache.service', () => {
  const actual = jest.requireActual('../../lib/transaction-cache.service');
  return {
    ...actual,
    transactionCacheService: {
      generateHash: jest.fn((key: string, type = '') => `hash:${key}|${type}`),
      getMany: jest.fn(),
      saveMany: jest.fn(),
    },
  };
});

import { env } from '../../config/env';
import { aiAdapter } from '../../lib/ai-adapter';
import { transactionCacheService } from '../../lib/transaction-cache.service';
import { CategorizationService } from './categorization.service';

const service = new CategorizationService();
const generate = aiAdapter.generate as jest.Mock;
const getMany = transactionCacheService.getMany as jest.Mock;
const saveMany = transactionCacheService.saveMany as jest.Mock;

const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

// Códigos no prompt: 1 Alimentação (1.1 Restaurante, 1.2 Supermercado), 2 Receitas (2.1 Salário),
// 3 Outros (3.1 Não Classificado).
const categories = [
  { id: 'cat-alim', name: 'Alimentação', parent_id: null, transaction_type: 'expense' as const },
  { id: 'sub-rest', name: 'Restaurante', parent_id: 'cat-alim', transaction_type: 'expense' as const },
  { id: 'sub-mercado', name: 'Supermercado', parent_id: 'cat-alim', transaction_type: 'expense' as const },
  { id: 'cat-rec', name: 'Receitas', parent_id: null, transaction_type: 'income' as const },
  { id: 'sub-salario', name: 'Salário/Pró-labore', parent_id: 'cat-rec', transaction_type: 'income' as const },
  { id: 'cat-outros', name: 'Outros', parent_id: null },
  { id: 'sub-outros', name: 'Não Classificado', parent_id: 'cat-outros' },
];

const aiReply = (items: Array<{ i: number; c: string; conf: number }>) =>
  ({ text: JSON.stringify(items), provider: 'gemini', durationMs: 5 });

beforeEach(() => {
  jest.resetAllMocks();
  (transactionCacheService.generateHash as jest.Mock).mockImplementation(
    (key: string, type = '') => `hash:${key}|${type}`,
  );
  getMany.mockResolvedValue(new Map());
  saveMany.mockResolvedValue(0);
});

describe('sanitizeData', () => {
  it('mascara CPF, CNPJ e e-mail', () => {
    expect(service.sanitizeData('Pix para 123.456.789-01')).toBe('Pix para [CPF]');
    expect(service.sanitizeData('Pagamento 12.345.678/0001-90')).toBe('Pagamento [CNPJ]');
    expect(service.sanitizeData('Transferencia para user@example.com')).toBe('Transferencia para [EMAIL]');
  });

  it('remove sufixo de data dd/mm', () => {
    expect(service.sanitizeData('PADARIA PAORAO 12/05')).toBe('PADARIA PAORAO');
  });
});

describe('buildCategoryMaps', () => {
  it('indexa pais, subs e o fallback Não Classificado', () => {
    const maps = service.buildCategoryMaps(categories);
    expect(maps.mainCatByName.get('alimentacao')?.id).toBe('cat-alim');
    expect(maps.subCatByKey.get('restaurante::cat-alim')?.id).toBe('sub-rest');
    expect(maps.fallbackCategory?.id).toBe('cat-outros');
    expect(maps.fallbackSubCategory?.id).toBe('sub-outros');
  });
  it('reconhece o nome antigo do fallback em banco sem a migration de revisao', () => {
    const legacy = categories.map((c) => (c.id === 'sub-outros' ? { ...c, name: 'Outros/Não Classificado' } : c));
    expect(service.buildCategoryMaps(legacy).fallbackSubCategory?.id).toBe('sub-outros');
  });

  it('usa qualquer sub de Outros quando a padrão não existe', () => {
    const maps = service.buildCategoryMaps([
      { id: 'o', name: 'Outros', parent_id: null },
      { id: 'o1', name: 'Diversos', parent_id: 'o' },
    ]);
    expect(maps.fallbackSubCategory?.id).toBe('o1');
  });

  it('sem categoria Outros não há fallback', () => {
    expect(service.buildCategoryMaps([{ id: 'a', name: 'A', parent_id: null }]).fallbackCategory).toBeUndefined();
  });
});

describe('buildCategoryCodeTable', () => {
  it('numera pais e subs e marca o tipo aceito', () => {
    const { promptBlock, bySubCode } = service.buildCategoryCodeTable(categories);
    expect(promptBlock).toContain('1 Alimentação [despesa]');
    expect(promptBlock).toContain('  1.2 Supermercado');
    expect(promptBlock).toContain('2 Receitas [receita]');
    expect(promptBlock).toContain('3 Outros [receita ou despesa]');
    expect(bySubCode.get('1.2')?.subCategory.id).toBe('sub-mercado');
    expect(bySubCode.has('1')).toBe(false);
  });
});

describe('categorizeTransactionsBatch', () => {
  it('categoriza em uma chamada de IA e grava só o que tem confiança', async () => {
    generate.mockResolvedValue(aiReply([
      { i: 0, c: '1.2', conf: 0.93 },
      { i: 1, c: '3.1', conf: 0.3 },
    ]));

    const results = await service.categorizeTransactionsBatch(
      [
        { description: 'SUPERMERCADO EXTRA 12/05', amount: 15000, type: 'expense' },
        { description: 'XYZ LTDA', amount: 900, type: 'expense' },
      ],
      USER,
      categories,
    );

    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith(expect.any(String), { format: 'json', temperature: 0 });
    expect(results[0]).toMatchObject({
      categoryId: 'cat-alim', subCategoryId: 'sub-mercado', confidence: 0.93, source: 'ai_generated', type: 'expense',
    });
    expect(results[1]).toMatchObject({ categoryId: 'cat-outros', subCategoryId: 'sub-outros', confidence: 0.3 });
    expect(saveMany).toHaveBeenCalledTimes(1);
    expect(saveMany.mock.calls[0][1]).toEqual([expect.objectContaining({ description: 'supermercado extra', confidence: 0.93 })]);
  });

  it('o prompt leva o valor em reais e nunca CPF/e-mail', async () => {
    generate.mockResolvedValue(aiReply([{ i: 0, c: '1.1', conf: 0.9 }]));

    await service.categorizeTransactionsBatch(
      [{ description: 'PIX 123.456.789-01 maria@x.com', amount: 5000, type: 'expense' }],
      USER,
      categories,
    );

    const prompt: string = generate.mock.calls[0][0];
    expect(prompt).toContain('[CPF]');
    expect(prompt).toContain('[EMAIL]');
    expect(prompt).not.toContain('123.456.789-01');
    expect(prompt).not.toContain('maria@x.com');
    expect(prompt).toContain('"v":"50.00"');
  });

  it('o prompt traz as dicas de PIX para pessoas, marketplace e assinaturas, e o fallback com o nome novo', async () => {
    generate.mockResolvedValue(aiReply([{ i: 0, c: '1.1', conf: 0.9 }]));

    await service.categorizeTransactionsBatch([{ description: 'PIX ENVIADO JOAO', amount: 5000, type: 'expense' }], USER, categories);

    const prompt: string = generate.mock.calls[0][0];
    expect(prompt).toContain('"Nao Classificado"');
    expect(prompt).not.toContain('Outros/Nao Classificado');
    expect(prompt).toContain('NOME DE UMA PESSOA');
    expect(prompt).toContain('"Enviado a pessoas"');
    expect(prompt).toContain('Marketplace/Lojas online');
    expect(prompt).toContain('Software/IA/Nuvem');
    expect(prompt).toContain('Pagamento de fatura do cartao');
    expect(prompt).toContain('PARCELAMENTO DE FATURA');
    expect(prompt).toContain('Transferencia entre contas');
  });

  it('lê o cache antes da IA e não chama a IA quando tudo é conhecido', async () => {
    getMany.mockResolvedValue(new Map([
      ['hash:padaria|expense', { category: 'Alimentação', subCategory: 'Restaurante', confidence: '0.9100' }],
    ]));

    const results = await service.categorizeTransactionsBatch(
      [{ description: 'PAG*PADARIA 03/12', amount: 800, type: 'expense' }],
      USER,
      categories,
    );

    expect(generate).not.toHaveBeenCalled();
    expect(results[0]).toMatchObject({
      categoryId: 'cat-alim', subCategoryId: 'sub-rest', confidence: 0.91, source: 'exact_match',
    });
    expect(getMany).toHaveBeenCalledWith(USER, ['hash:padaria|expense']);
  });

  it('ignora cache com categoria que o usuário não tem mais e manda para a IA', async () => {
    getMany.mockResolvedValue(new Map([
      ['hash:padaria|expense', { category: 'Categoria Apagada', subCategory: 'X', confidence: '0.9' }],
    ]));
    generate.mockResolvedValue(aiReply([{ i: 0, c: '1.1', conf: 0.8 }]));

    const results = await service.categorizeTransactionsBatch(
      [{ description: 'padaria', amount: 800, type: 'expense' }], USER, categories,
    );

    expect(generate).toHaveBeenCalledTimes(1);
    expect(results[0].subCategoryId).toBe('sub-rest');
  });

  it('agrupa o mesmo estabelecimento: uma linha na IA, todas com o resultado', async () => {
    generate.mockResolvedValue(aiReply([{ i: 0, c: '1.2', conf: 0.9 }]));

    const results = await service.categorizeTransactionsBatch(
      [
        { description: 'MERCADO LUZ 01/03', amount: 1000, type: 'expense' },
        { description: 'Mercado Luz 02/03', amount: 2000, type: 'expense' },
        { description: 'mercado luz', amount: 3000, type: 'expense' },
      ],
      USER,
      categories,
    );

    expect(generate.mock.calls[0][0].match(/"t":"/g)).toHaveLength(1);
    expect(results.map((r) => r.subCategoryId)).toEqual(['sub-mercado', 'sub-mercado', 'sub-mercado']);
    expect(results.map((r) => r.amount)).toEqual([1000, 2000, 3000]);
  });

  it('mesmo nome com tipo diferente são grupos diferentes', async () => {
    generate.mockResolvedValue(aiReply([
      { i: 0, c: '1.2', conf: 0.9 },
      { i: 1, c: '2.1', conf: 0.9 },
    ]));

    const results = await service.categorizeTransactionsBatch(
      [
        { description: 'LOJA X', amount: 1000, type: 'expense' },
        { description: 'LOJA X', amount: 1000, type: 'income' },
      ],
      USER,
      categories,
    );

    expect(results[0].categoryId).toBe('cat-alim');
    expect(results[1].categoryId).toBe('cat-rec');
  });

  it('infere o tipo pelo sinal quando não vem informado', async () => {
    generate.mockResolvedValue(aiReply([{ i: 0, c: '2.1', conf: 0.9 }, { i: 1, c: '1.1', conf: 0.9 }]));

    const results = await service.categorizeTransactionsBatch(
      [{ description: 'EMPRESA SA', amount: 500000 }, { description: 'RESTAURANTE Z', amount: -4000 }],
      USER,
      categories,
    );

    expect(results.map((r) => r.type)).toEqual(['income', 'expense']);
  });

  it('rejeita categoria incompatível com o tipo e cai em Outros', async () => {
    generate.mockResolvedValue(aiReply([{ i: 0, c: '2.1', conf: 0.95 }]));

    const results = await service.categorizeTransactionsBatch(
      [{ description: 'LOJA QUALQUER', amount: 1000, type: 'expense' }], USER, categories,
    );

    expect(results[0]).toMatchObject({ categoryId: 'cat-outros', confidence: 0, source: 'fallback' });
    expect(saveMany).not.toHaveBeenCalled();
  });

  it('código inexistente, índice fora do lote e item ausente viram fallback', async () => {
    generate.mockResolvedValue(aiReply([{ i: 0, c: '9.9', conf: 0.9 }, { i: 7, c: '1.1', conf: 0.9 }]));

    const results = await service.categorizeTransactionsBatch(
      [
        { description: 'A ESTAB', amount: 100, type: 'expense' },
        { description: 'B ESTAB', amount: 100, type: 'expense' },
      ],
      USER,
      categories,
    );

    expect(results.map((r) => r.source)).toEqual(['fallback', 'fallback']);
  });

  it('limita confiança a [0,1] e tolera conf inválido', async () => {
    generate.mockResolvedValue({
      text: '[{"i":0,"c":"1.1","conf":7},{"i":1,"c":"1.2","conf":"alto"}]',
      provider: 'gemini',
      durationMs: 1,
    });

    const results = await service.categorizeTransactionsBatch(
      [{ description: 'AAA', amount: 1, type: 'expense' }, { description: 'BBB', amount: 1, type: 'expense' }],
      USER,
      categories,
    );

    expect(results.map((r) => r.confidence)).toEqual([1, 0]);
  });

  it('item malformado na resposta é descartado sem perder os demais do bloco', async () => {
    generate.mockResolvedValue({
      text: '[{"i":0,"c":"1.1","conf":0.9},{"i":1,"c":null,"conf":0.9},{"foo":1},{"i":-3,"c":"1.2","conf":0.9}]',
      provider: 'gemini',
      durationMs: 1,
    });

    const results = await service.categorizeTransactionsBatch(
      [{ description: 'AAA', amount: 1, type: 'expense' }, { description: 'BBB', amount: 1, type: 'expense' }],
      USER,
      categories,
    );

    expect(generate).toHaveBeenCalledTimes(1);
    expect(results.map((r) => r.source)).toEqual(['ai_generated', 'fallback']);
  });

  it('array sem nenhum item válido devolve tudo como Outros', async () => {
    generate.mockResolvedValue({ text: '[1]', provider: 'gemini', durationMs: 1 });

    const [result] = await service.categorizeTransactionsBatch(
      [{ description: 'AAA', amount: 1, type: 'expense' }], USER, categories,
    );

    expect(result.source).toBe('fallback');
  });

  it('passou do prazo da requisição: blocos pendentes viram Outros sem esperar o provedor', async () => {
    const original = env.AI_CATEGORIZATION_DEADLINE_MS;
    (env as { AI_CATEGORIZATION_DEADLINE_MS: number }).AI_CATEGORIZATION_DEADLINE_MS = 20;
    generate.mockImplementation(() => new Promise(() => undefined));

    try {
      const started = Date.now();
      const [result] = await service.categorizeTransactionsBatch(
        [{ description: 'AAA', amount: 1, type: 'expense' }], USER, categories,
      );

      expect(Date.now() - started).toBeLessThan(1000);
      expect(result).toMatchObject({ source: 'fallback', confidence: 0 });
      expect(saveMany).not.toHaveBeenCalled();
    } finally {
      (env as { AI_CATEGORIZATION_DEADLINE_MS: number }).AI_CATEGORIZATION_DEADLINE_MS = original;
    }
  });

  it('prazo já esgotado não chama a IA', async () => {
    const original = env.AI_CATEGORIZATION_DEADLINE_MS;
    (env as { AI_CATEGORIZATION_DEADLINE_MS: number }).AI_CATEGORIZATION_DEADLINE_MS = 0;
    const chunkSize = env.AI_CATEGORIZATION_CHUNK_SIZE;
    (env as { AI_CATEGORIZATION_CHUNK_SIZE: number }).AI_CATEGORIZATION_CHUNK_SIZE = 1;

    try {
      const results = await service.categorizeTransactionsBatch(
        [{ description: 'AAA', amount: 1, type: 'expense' }, { description: 'BBB', amount: 1, type: 'expense' }], USER, categories,
      );

      expect(generate).not.toHaveBeenCalled();
      expect(results.map((r) => r.source)).toEqual(['fallback', 'fallback']);
    } finally {
      (env as { AI_CATEGORIZATION_DEADLINE_MS: number }).AI_CATEGORIZATION_DEADLINE_MS = original;
      (env as { AI_CATEGORIZATION_CHUNK_SIZE: number }).AI_CATEGORIZATION_CHUNK_SIZE = chunkSize;
    }
  });

  it('tenta o bloco de novo quando a primeira resposta é inválida', async () => {
    generate
      .mockResolvedValueOnce({ text: 'desculpe, não sei', provider: 'gemini', durationMs: 1 })
      .mockResolvedValueOnce(aiReply([{ i: 0, c: '1.1', conf: 0.9 }]));

    const results = await service.categorizeTransactionsBatch(
      [{ description: 'RESTAURANTE Z', amount: 100, type: 'expense' }], USER, categories,
    );

    expect(generate).toHaveBeenCalledTimes(2);
    expect(results[0].source).toBe('ai_generated');
  });

  it('bloco que falha duas vezes devolve Outros sem gravar cache e sem derrubar o lote', async () => {
    generate.mockRejectedValue(new Error('All AI providers failed'));

    const results = await service.categorizeTransactionsBatch(
      [{ description: 'RESTAURANTE Z', amount: 100, type: 'expense' }], USER, categories,
    );

    expect(generate).toHaveBeenCalledTimes(2);
    expect(results[0]).toMatchObject({ categoryId: 'cat-outros', confidence: 0, source: 'fallback' });
    expect(saveMany).not.toHaveBeenCalled();
  });

  it('divide em blocos do tamanho configurado, um prompt por bloco', async () => {
    const original = env.AI_CATEGORIZATION_CHUNK_SIZE;
    (env as { AI_CATEGORIZATION_CHUNK_SIZE: number }).AI_CATEGORIZATION_CHUNK_SIZE = 2;
    generate.mockImplementation(async (prompt: string) => {
      const count = (prompt.match(/"t":"/g) ?? []).length;
      return aiReply(Array.from({ length: count }, (_, i) => ({ i, c: '1.1', conf: 0.9 })));
    });

    try {
      const transactions = Array.from({ length: 5 }, (_, n) => ({ description: `LOJA ${'ABCDE'[n]}${'ABCDE'[n]}`, amount: 100, type: 'expense' as const }));
      const results = await service.categorizeTransactionsBatch(transactions, USER, categories);

      expect(generate).toHaveBeenCalledTimes(3);
      expect(results).toHaveLength(5);
      expect(results.every((r) => r.source === 'ai_generated')).toBe(true);
    } finally {
      (env as { AI_CATEGORIZATION_CHUNK_SIZE: number }).AI_CATEGORIZATION_CHUNK_SIZE = original;
    }
  });

  it('descrição sem chave utilizável vai para a IA mas nunca para o cache', async () => {
    generate.mockResolvedValue(aiReply([{ i: 0, c: '1.1', conf: 0.95 }]));

    await service.categorizeTransactionsBatch(
      [{ description: '12/05', amount: 100, type: 'expense' }], USER, categories,
    );

    expect(getMany).toHaveBeenCalledWith(USER, []);
    expect(saveMany).not.toHaveBeenCalled();
  });

  it('falha ao gravar o cache não afeta o resultado', async () => {
    generate.mockResolvedValue(aiReply([{ i: 0, c: '1.1', conf: 0.95 }]));
    saveMany.mockRejectedValue(new Error('db'));

    const results = await service.categorizeTransactionsBatch(
      [{ description: 'RESTAURANTE Z', amount: 100, type: 'expense' }], USER, categories,
    );

    expect(results[0].subCategoryId).toBe('sub-rest');
  });

  it('data ausente vira undefined e a descrição original é preservada', async () => {
    generate.mockResolvedValue(aiReply([{ i: 0, c: '1.1', conf: 0.9 }]));

    const [result] = await service.categorizeTransactionsBatch(
      [{ description: 'Restaurante Z 12/05', amount: 100, type: 'expense', date: null }], USER, categories,
    );

    expect(result.description).toBe('Restaurante Z 12/05');
    expect(result.date).toBeUndefined();
  });

  it('sem categoria Outros e sem acerto devolve o nome de fallback sem IDs', async () => {
    generate.mockRejectedValue(new Error('x'));

    const [result] = await service.categorizeTransactionsBatch(
      [{ description: 'LOJA Y', amount: 100, type: 'expense' }],
      USER,
      [{ id: 'a', name: 'Alimentação', parent_id: null }],
    );

    expect(result).toMatchObject({ categoryName: 'Outros', subCategoryName: 'Não Classificado', confidence: 0 });
    expect(result.categoryId).toBeUndefined();
  });
});

describe('extractTransactionsFromText', () => {
  it('extrai transações e mascara dados pessoais do texto enviado à IA', async () => {
    generate.mockResolvedValue({
      text: '[{"description":"Padaria","amount":-12.5,"date":"2026-11-02"},{"description":"Salário","amount":3000,"date":null}]',
      provider: 'gemini',
      durationMs: 1,
    });

    const result = await service.extractTransactionsFromText('Titular 123.456.789-01 ...');

    expect(result).toEqual([
      { description: 'Padaria', amount: -12.5, date: '2026-11-02' },
      { description: 'Salário', amount: 3000, date: undefined },
    ]);
    expect(generate.mock.calls[0][0]).not.toContain('123.456.789-01');
  });

  it('retorna [] quando a IA falha', async () => {
    generate.mockRejectedValue(new Error('down'));
    expect(await service.extractTransactionsFromText('texto')).toEqual([]);
  });

  it('retorna [] quando não há array JSON', async () => {
    generate.mockResolvedValue({ text: 'nada', provider: 'gemini', durationMs: 1 });
    expect(await service.extractTransactionsFromText('texto')).toEqual([]);
  });

  it('retorna [] quando o JSON não bate com o schema', async () => {
    generate.mockResolvedValue({ text: '[{"foo":1}]', provider: 'gemini', durationMs: 1 });
    expect(await service.extractTransactionsFromText('texto')).toEqual([]);
  });
});
