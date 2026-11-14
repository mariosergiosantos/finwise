import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { internalServiceHeader, sampleCategories } from './helpers/auth';
import {
  aiProviderStubBaseUrl,
  countAiGenerateRequestsContaining,
  stubAiCategorizationResponse,
} from './helpers/wiremock';

const AI = aiProviderStubBaseUrl();

let app: FastifyInstance;
let prisma: PrismaClient;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

/**
 * Achado 8 (pentest 2026-09-26): TransactionCache/CompanyIntelligence não tinham
 * userId — a categorização de IA de um tenant vazava para outro tenant com a
 * mesma descrição normalizada. Estes testes provam que, após a correção, um
 * usuário nunca recebe a categoria cacheada por outro.
 */
describe('Jornada: isolamento do cache de IA por usuário (achado 8)', () => {
  it('CompanyIntelligence de um usuário não é servida para outro — a IA é chamada de novo (caminho comum, batch)', async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const description = 'LOJA TENANT ISOLADO INTEL';

    // Usuário A já tem uma CompanyIntelligence cacheada para esta descrição.
    await prisma.companyIntelligence.create({
      data: {
        userId: userA,
        rawDescription: description,
        category: 'Alimentação',
        subCategory: 'Restaurantes',
        confidence: 0.9,
      },
    });

    // A IA, se chamada de fato para esta descrição, responde com uma categoria
    // BEM diferente — assim dá para distinguir "veio do cache de A" de "chamou a IA".
    await stubAiCategorizationResponse(AI, description, [
      { index: 0, categoryName: 'Outros', subCategoryName: 'Outros/Não Classificado', confidence: 0.8 },
    ]);

    const resA = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      headers: internalServiceHeader(),
      payload: {
        userId: userA,
        transactions: [{ description, amount: -1000, type: 'expense' }],
        categories: sampleCategories,
      },
    });
    expect(resA.statusCode).toBe(200);
    expect(resA.json().results[0].categoryName).toBe('Alimentação');

    const requestsBeforeB = await countAiGenerateRequestsContaining(AI, description);

    const resB = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      headers: internalServiceHeader(),
      payload: {
        userId: userB,
        transactions: [{ description, amount: -1000, type: 'expense' }],
        categories: sampleCategories,
      },
    });
    expect(resB.statusCode).toBe(200);

    // B NÃO herda a categoria de A: a busca de CompanyIntelligence é escopada por
    // userId, então B não encontra a linha de A e a IA é consultada de novo.
    expect(resB.json().results[0].categoryName).not.toBe('Alimentação');
    expect(resB.json().results[0].categoryName).toBe('Outros');

    const requestsAfterB = await countAiGenerateRequestsContaining(AI, description);
    expect(requestsAfterB).toBeGreaterThan(requestsBeforeB);

    // Nenhuma escrita cross-tenant: a linha de CompanyIntelligence continua sendo só a de A.
    const intelRows = await prisma.companyIntelligence.findMany({ where: { rawDescription: description } });
    expect(intelRows).toHaveLength(1);
    expect(intelRows[0].userId).toBe(userA);
  });

  it('TransactionCache de um usuário não é servido para outro no fallback individual', async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const targetDescription = 'DESCRICAO ALVO FALLBACK ISOLADO';

    // Duas descrições únicas: o stub genérico de categorização em lote só resolve
    // o índice 0 (ver helpers/wiremock.ts) — a segunda cai no fallback individual,
    // que é o único caminho que lê TransactionCache por hash (achado 8).
    const transactions = [
      { description: 'FILLER PARA INDICE ZERO ISOLADO', amount: -100, type: 'expense' as const },
      { description: targetDescription, amount: -700, type: 'expense' as const },
    ];

    const { transactionCacheService } = await import('../../lib/transaction-cache.service');
    const { categorizationService } = await import('../../modules/categorization/categorization.service');
    const hash = transactionCacheService.generateHash(categorizationService.sanitizeData(targetDescription));

    // Usuário A já tem essa descrição cacheada.
    await prisma.transactionCache.create({
      data: {
        userId: userA,
        transactionHash: hash,
        description: targetDescription,
        category: 'Alimentação',
        subCategory: 'Restaurantes',
        confidence: 0.95,
      },
    });

    const resA = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      headers: internalServiceHeader(),
      payload: { userId: userA, transactions, categories: sampleCategories },
    });
    expect(resA.statusCode).toBe(200);
    const targetResultA = resA.json().results.find((r: any) => r.description === targetDescription);
    expect(targetResultA.categoryName).toBe('Alimentação');

    // Marcador exclusivo do prompt INDIVIDUAL (tryDirectCategorization): "Especialista em
    // Classificacao..." abre tanto o prompt individual quanto o de lote (mesma frase nos
    // dois), então sozinho ele não prova qual dos dois foi chamado. "Estabelecimento/Descricao:"
    // só existe no prompt individual — combinado com a descrição-alvo, identifica exatamente
    // a chamada que queremos provar (ou não) que aconteceu.
    const individualPromptMarkers = ['Estabelecimento/Descricao:', targetDescription];

    // Nenhuma chamada de IA individual foi feita para A (cache exato resolveu direto).
    const individualCallsBeforeB = await countAiGenerateRequestsContaining(AI, individualPromptMarkers);

    const resB = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      headers: internalServiceHeader(),
      payload: { userId: userB, transactions, categories: sampleCategories },
    });
    expect(resB.statusCode).toBe(200);
    const targetResultB = resB.json().results.find((r: any) => r.description === targetDescription);

    // B não herda a categoria cacheada por A para o hash idêntico.
    expect(targetResultB.categoryName).not.toBe('Alimentação');

    const individualCallsAfterB = await countAiGenerateRequestsContaining(AI, individualPromptMarkers);
    expect(individualCallsAfterB).toBeGreaterThan(individualCallsBeforeB);

    // A linha de cache de A continua intacta e é a única para este hash.
    const cacheRows = await prisma.transactionCache.findMany({ where: { transactionHash: hash } });
    const rowForA = cacheRows.find((r) => r.userId === userA);
    expect(rowForA?.category).toBe('Alimentação');
  });
});
