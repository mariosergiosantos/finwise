import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { env } from '../../config/env';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { TEST_USER_ID, sampleCategories } from './helpers/auth';

let _app: FastifyInstance;
let prisma: PrismaClient;
let testRedis: Redis;
let startCategorizationWorker: typeof import('../../workers/categorization.worker').startCategorizationWorker;
let stopCategorizationWorker: typeof import('../../workers/categorization.worker').stopCategorizationWorker;

beforeAll(async () => {
  ({ app: _app, prisma } = await startIntegrationRuntime());
  testRedis = new Redis(env.REDIS_URL);
  // Importado dinamicamente APOS startIntegrationRuntime(): esse helper roda jest.resetModules()
  // internamente antes de importar `app`/`prisma`. Um `import` estatico do worker no topo do
  // arquivo resolveria um `PrismaClient` de ANTES do reset — uma segunda instancia concorrente
  // apontando para o mesmo banco, o que quebra o engine WASM do Prisma 7 (panic "attempted to
  // take ownership of Rust value while it was borrowed"). Importar depois garante que o worker
  // reutiliza o mesmo registro de modulos (e o mesmo PrismaClient) que o `app` sob teste.
  ({ startCategorizationWorker, stopCategorizationWorker } = await import('../../workers/categorization.worker'));
});

afterAll(async () => {
  await testRedis.quit();
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

async function findResultInStream(
  stream: string,
  requestId: string,
  attempts = 30,
  intervalMs = 300,
): Promise<Record<string, string> | null> {
  for (let i = 0; i < attempts; i++) {
    const entries = await testRedis.xrange(stream, '-', '+');
    for (const [, fields] of entries) {
      const obj: Record<string, string> = {};
      for (let j = 0; j < fields.length; j += 2) obj[fields[j]] = fields[j + 1];
      if (obj.requestId === requestId) return obj;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return null;
}

describe('Jornada: consumo de Redis Streams (worker de categorização)', () => {
  it('processa uma requisicao de categorizacao via Redis Stream e publica o resultado', async () => {
    const workerPromise = startCategorizationWorker();
    try {
      const requestId = 'req-stream-test-1';
      await testRedis.xadd(
        'ai.categorization_requests', '*',
        'requestId', requestId,
        'userId', TEST_USER_ID,
        'transactions', JSON.stringify([{ description: 'RESTAURANTE BOM', amount: -5000, type: 'expense' }]),
        'categories', JSON.stringify(sampleCategories),
        'correlationId', 'corr-stream-test-1',
      );

      // poll no stream de saida ate aparecer uma entrada com esse requestId (timeout generoso,
      // o worker so consulta a cada BLOCK_MS=5000ms no pior caso)
      const found = await findResultInStream('ai.categorization_results', requestId);

      expect(found).not.toBeNull();
      expect(found?.error).toBeUndefined();
      const results = JSON.parse(found!.results);
      expect(results[0].categoryName).toBe('Alimentação');
    } finally {
      stopCategorizationWorker();
      await workerPromise;
    }
  }, 30000); // timeout do teste generoso por causa do polling + BLOCK_MS

  it('reconhece (ack) e ignora mensagem malformada no stream de entrada, sem publicar resultado', async () => {
    const workerPromise = startCategorizationWorker();
    try {
      const requestId = 'req-stream-test-malformed';
      // mensagem malformada: falta "transactions" e "categories"
      await testRedis.xadd(
        'ai.categorization_requests', '*',
        'requestId', requestId,
        'userId', TEST_USER_ID,
      );

      // em seguida, uma mensagem valida para confirmar que o worker seguiu consumindo
      // normalmente apos descartar a malformada (senao o teste ficaria preso ate o timeout).
      const followUpRequestId = 'req-stream-test-followup';
      await testRedis.xadd(
        'ai.categorization_requests', '*',
        'requestId', followUpRequestId,
        'userId', TEST_USER_ID,
        'transactions', JSON.stringify([{ description: 'RESTAURANTE BOM', amount: -5000, type: 'expense' }]),
        'categories', JSON.stringify(sampleCategories),
        'correlationId', 'corr-stream-test-followup',
      );

      const followUpFound = await findResultInStream('ai.categorization_results', followUpRequestId);
      expect(followUpFound).not.toBeNull();

      const malformedFound = await findResultInStream('ai.categorization_results', requestId, 1, 0);
      expect(malformedFound).toBeNull();
    } finally {
      stopCategorizationWorker();
      await workerPromise;
    }
  }, 30000);
});
