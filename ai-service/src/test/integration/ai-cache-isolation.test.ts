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
 * Achado 8 (pentest 2026-09-26): TransactionCache não tinha userId — a categorização
 * de IA de um tenant vazava para outro tenant com a mesma descrição normalizada.
 * Estes testes provam que um usuário nunca recebe a categoria cacheada por outro.
 */
describe('Jornada: isolamento do cache de IA por usuário (achado 8)', () => {
  it('TransactionCache de um usuário não é servido para outro — a IA é chamada de novo', async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const description = 'LOJA TENANT ISOLADO';

    const { transactionCacheService } = await import('../../lib/transaction-cache.service');
    const { merchantKey } = await import('../../lib/merchant-key');
    const key = merchantKey(description);
    const hash = transactionCacheService.generateHash(key, 'expense');

    // Usuário A já tem a categoria cacheada para este estabelecimento.
    await prisma.transactionCache.create({
      data: {
        userId: userA,
        transactionHash: hash,
        description: key,
        category: 'Alimentação',
        subCategory: 'Restaurantes',
        confidence: 0.95,
      },
    });

    // Se a IA for chamada de fato, responde com "Outros" (código 2.1) — assim dá para
    // distinguir "veio do cache de A" de "chamou a IA".
    await stubAiCategorizationResponse(AI, description, [{ i: 0, c: '2.1', conf: 0.8 }]);

    const payloadFor = (userId: string) => ({
      userId,
      transactions: [{ description, amount: -1000, type: 'expense' as const }],
      categories: sampleCategories,
    });

    const callsBeforeA = await countAiGenerateRequestsContaining(AI, description);
    const resA = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      headers: internalServiceHeader(),
      payload: payloadFor(userA),
    });
    expect(resA.statusCode).toBe(200);
    expect(resA.json().results[0]).toMatchObject({ categoryName: 'Alimentação', source: 'exact_match' });
    // A foi resolvido pelo cache: nenhuma chamada nova à IA.
    expect(await countAiGenerateRequestsContaining(AI, description)).toBe(callsBeforeA);

    const resB = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      headers: internalServiceHeader(),
      payload: payloadFor(userB),
    });
    expect(resB.statusCode).toBe(200);

    // B NÃO herda a categoria de A: a IA é consultada e responde "Outros".
    expect(resB.json().results[0].categoryName).toBe('Outros');
    expect(await countAiGenerateRequestsContaining(AI, description)).toBeGreaterThan(callsBeforeA);

    // A linha de cache de A continua intacta; B ganhou a sua própria.
    const rows = await prisma.transactionCache.findMany({ where: { transactionHash: hash } });
    expect(rows.find((r) => r.userId === userA)?.category).toBe('Alimentação');
    expect(rows.find((r) => r.userId === userB)?.category).toBe('Outros');
  });

  it('mesmo estabelecimento com sufixos diferentes reaproveita o cache do próprio usuário', async () => {
    const user = randomUUID();

    await stubAiCategorizationResponse(AI, 'PADARIA REAPROVEITADA', [{ i: 0, c: '1.1', conf: 0.9 }]);

    const first = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      headers: internalServiceHeader(),
      payload: {
        userId: user,
        transactions: [{ description: 'PADARIA REAPROVEITADA 01/03', amount: -1000, type: 'expense' }],
        categories: sampleCategories,
      },
    });
    expect(first.json().results[0].source).toBe('ai_generated');

    const callsAfterFirst = await countAiGenerateRequestsContaining(AI, 'PADARIA REAPROVEITADA');

    const second = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      headers: internalServiceHeader(),
      payload: {
        userId: user,
        transactions: [{ description: 'Padaria Reaproveitada 02/03', amount: -2000, type: 'expense' }],
        categories: sampleCategories,
      },
    });
    expect(second.json().results[0]).toMatchObject({ categoryName: 'Alimentação', source: 'exact_match' });
    expect(await countAiGenerateRequestsContaining(AI, 'PADARIA REAPROVEITADA')).toBe(callsAfterFirst);
  });
});
