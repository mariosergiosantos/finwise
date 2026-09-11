# Services Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Integrar `core-finance-service` ↔ `ai-service` via HTTP síncrono, adicionar consumers `billing.plan_updated` em `core-finance-service` e `auth-service`, e criar o gateway nginx na porta 9000.

**Architecture:** HTTP sincrono com fail-open para comunicacao core->ai; Redis Streams (`billing.plan_updated`) para invalidacao de cache em dois servicos; nginx como gateway publico em modo hibrido, com rotas migradas indo para microservicos e o restante fazendo fallback para o monolito. O monolito `backend/` nao e alterado em nenhuma etapa.

**Tech Stack:** Fastify 5, TypeScript, ioredis, Redis Streams, nginx:1.27-alpine, Jest + ts-jest, fetch nativo (Node 18+)

---

## Mapa de Arquivos

| Ação | Arquivo |
|---|---|
| Criar | `ai-service/src/modules/categorization/categorization.schema.ts` — adicionar `extractRequestSchema` |
| Modificar | `ai-service/src/modules/categorization/categorization.controller.ts` — adicionar `extractTransactionsHandler` |
| Modificar | `ai-service/src/modules/categorization/categorization.routes.ts` — registrar `POST /extract` |
| Criar | `core-finance-service/src/lib/ai-service.client.ts` |
| Criar | `core-finance-service/src/lib/ai-service.client.test.ts` |
| Modificar | `core-finance-service/src/config/env.ts` — adicionar `AI_SERVICE_URL` |
| Modificar | `core-finance-service/jest.setup.ts` — adicionar `AI_SERVICE_URL` |
| Modificar | `core-finance-service/src/modules/transactions/transaction.service.ts` — trocar `this.aiService` por `aiServiceClient` |
| Criar | `core-finance-service/src/workers/billing-events.worker.ts` |
| Criar | `core-finance-service/src/workers/billing-events.worker.test.ts` |
| Modificar | `core-finance-service/src/server.ts` — iniciar worker |
| Criar | `auth-service/src/lib/plan-cache.ts` |
| Criar | `auth-service/src/lib/plan-cache.test.ts` |
| Modificar | `auth-service/src/modules/auth/current-plan.ts` — envolver com cache |
| Criar | `auth-service/src/workers/billing-events.worker.ts` |
| Criar | `auth-service/src/workers/billing-events.worker.test.ts` |
| Modificar | `auth-service/src/server.ts` — iniciar worker |
| Criar | `nginx/nginx.conf` |
| Criar | `nginx/docker-compose.yml` |
| Modificar | `backend/MIGRATION.md` — marcar itens concluídos |

---

## Task 1: Endpoint `POST /internal/extract` no ai-service

**Files:**
- Modify: `ai-service/src/modules/categorization/categorization.schema.ts`
- Modify: `ai-service/src/modules/categorization/categorization.controller.ts`
- Modify: `ai-service/src/modules/categorization/categorization.routes.ts`

- [ ] **Step 1: Adicionar schemas ao categorization.schema.ts**

No final do arquivo `ai-service/src/modules/categorization/categorization.schema.ts`, adicionar:

```typescript
export const extractRequestSchema = z.object({
  text: z.string().min(1),
});

export type ExtractRequest = z.infer<typeof extractRequestSchema>;
```

- [ ] **Step 2: Adicionar handler ao categorization.controller.ts**

No final do arquivo `ai-service/src/modules/categorization/categorization.controller.ts`, adicionar:

```typescript
/**
 * POST /internal/extract
 * Extrai transações de texto livre usando IA.
 */
export async function extractTransactionsHandler(
  request: FastifyRequest<{ Body: { text: string } }>,
  reply: FastifyReply,
) {
  const { text } = request.body;
  const transactions = await categorizationService.extractTransactionsFromText(text);
  return reply.status(200).send({ transactions });
}
```

- [ ] **Step 3: Registrar rota no categorization.routes.ts**

Adicionar o import do novo handler e a rota:

```typescript
// Adicionar import:
import { categorizeSyncHandler, categorizationStatsHandler, extractTransactionsHandler } from './categorization.controller';

// Adicionar dentro de categorizationRoutes(), depois do GET /categorize/stats:
app.post('/extract', {
  preHandler: [verifyServiceToken],
  schema: {
    tags: ['Internal - Categorization'],
    summary: 'Extrai transações de texto livre com IA',
    security: [{ serviceToken: [] }],
  },
  handler: extractTransactionsHandler,
});
```

- [ ] **Step 4: Verificar build do ai-service**

```bash
cd ai-service && npm run build
```

Esperado: zero erros TypeScript

- [ ] **Step 5: Rodar testes do ai-service**

```bash
cd ai-service && npm test
```

Esperado: 23 testes passando (os existentes — o handler `extractTransactionsHandler` usa `categorizationService.extractTransactionsFromText` que já é coberto pelos testes existentes de `categorization.service.test.ts`)

- [ ] **Step 6: Commit**

```bash
cd ai-service
git add src/modules/categorization/categorization.schema.ts \
        src/modules/categorization/categorization.controller.ts \
        src/modules/categorization/categorization.routes.ts
git commit -m "feat(ai-service): add POST /internal/extract endpoint"
```

---

## Task 2: `AiServiceClient` no core-finance-service

**Files:**
- Create: `core-finance-service/src/lib/ai-service.client.ts`
- Create: `core-finance-service/src/lib/ai-service.client.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

Criar `core-finance-service/src/lib/ai-service.client.test.ts`:

```typescript
jest.mock('../config/env', () => ({
  env: {
    AI_SERVICE_URL: 'http://ai-service:3004',
    SERVICE_TOKEN: 'test-token',
  },
}));

import { AiServiceClient } from './ai-service.client';

const client = new AiServiceClient('http://ai-service:3004', 'test-token');

const sampleCategories = [
  { id: 'cat-1', name: 'Alimentação', parent_id: null },
];

const sampleTransactions = [
  { description: 'PADARIA X', amount: -2500, date: '2026-05-10' },
];

describe('AiServiceClient', () => {
  beforeEach(() => {
    jest.resetAllMocks();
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
          headers: expect.objectContaining({ 'x-service-token': 'test-token' }),
        }),
      );
    });

    it('retorna fallback Outros quando ai-service está indisponível (timeout)', async () => {
      (global.fetch as jest.Mock).mockRejectedValue(new Error('Connection refused'));

      const results = await client.categorize('user-1', sampleTransactions, sampleCategories);

      expect(results).toHaveLength(1);
      expect(results[0].categoryName).toBe('Outros');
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

      const result = await client.extractTransactions('Extrato do mês...');

      expect(result).toHaveLength(1);
      expect(result[0].description).toBe('SALARIO');
      expect(result[0].amount).toBe(500000);
    });

    it('retorna array vazio quando ai-service está indisponível', async () => {
      (global.fetch as jest.Mock).mockRejectedValue(new Error('Connection refused'));

      const result = await client.extractTransactions('texto qualquer');

      expect(result).toEqual([]);
    });

    it('retorna array vazio quando ai-service retorna status não-OK', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 500,
      });

      const result = await client.extractTransactions('texto qualquer');

      expect(result).toEqual([]);
    });

    it('envia text no body com x-service-token', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ transactions: [] }),
      });

      await client.extractTransactions('meu extrato');

      const [, options] = (global.fetch as jest.Mock).mock.calls[0];
      expect(JSON.parse(options.body).text).toBe('meu extrato');
      expect(options.headers['x-service-token']).toBe('test-token');
    });
  });
});
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

```bash
cd core-finance-service && npx jest src/lib/ai-service.client.test.ts
```

Esperado: FAIL com `Cannot find module './ai-service.client'`

- [ ] **Step 3: Criar ai-service.client.ts**

Criar `core-finance-service/src/lib/ai-service.client.ts`:

```typescript
import { env } from '../config/env';

export interface AiTransaction {
  description: string;
  amount: number;
  date?: string | null;
  type?: 'income' | 'expense';
}

export interface AiCategory {
  id: string;
  name: string;
  parent_id?: string | null;
}

export interface AiCategorizedResult {
  description: string;
  amount: number;
  date?: string | null;
  type?: 'income' | 'expense';
  categoryId?: string;
  categoryName: string;
  subCategoryId?: string;
  subCategoryName?: string;
  confidence: number;
  source?: string;
}

export interface AiExtractedTransaction {
  description: string;
  amount: number;
  date?: string;
}

export class AiServiceClient {
  private readonly baseUrl: string;
  private readonly serviceToken: string;
  private readonly timeoutMs = 15_000;

  constructor(baseUrl: string, serviceToken: string) {
    this.baseUrl = baseUrl;
    this.serviceToken = serviceToken;
  }

  async categorize(
    userId: string,
    transactions: AiTransaction[],
    categories: AiCategory[],
  ): Promise<AiCategorizedResult[]> {
    try {
      const response = await fetch(new URL('/internal/categorize', this.baseUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': this.serviceToken,
        },
        body: JSON.stringify({ userId, transactions, categories }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!response.ok) {
        throw new Error(`ai-service /categorize returned ${response.status}`);
      }

      const data = (await response.json()) as { results: AiCategorizedResult[] };
      return data.results;
    } catch (err) {
      console.warn(
        '[AiServiceClient] categorize falhou — usando fallback Outros:',
        err instanceof Error ? err.message : String(err),
      );
      return transactions.map((t) => ({
        ...t,
        categoryName: 'Outros',
        confidence: 0,
      }));
    }
  }

  async extractTransactions(text: string): Promise<AiExtractedTransaction[]> {
    try {
      const response = await fetch(new URL('/internal/extract', this.baseUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': this.serviceToken,
        },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!response.ok) {
        throw new Error(`ai-service /extract returned ${response.status}`);
      }

      const data = (await response.json()) as { transactions: AiExtractedTransaction[] };
      return data.transactions;
    } catch (err) {
      console.warn(
        '[AiServiceClient] extractTransactions falhou — retornando array vazio:',
        err instanceof Error ? err.message : String(err),
      );
      return [];
    }
  }
}

export const aiServiceClient = new AiServiceClient(
  env.IA_SERVICE_URL,
  env.SERVICE_TOKEN,
);
```

- [ ] **Step 4: Rodar o teste para confirmar que passa**

```bash
cd core-finance-service && npx jest src/lib/ai-service.client.test.ts
```

Esperado: 7 testes PASS

- [ ] **Step 5: Commit**

```bash
cd core-finance-service
git add src/lib/ai-service.client.ts src/lib/ai-service.client.test.ts
git commit -m "feat(core-finance-service): add AiServiceClient with fail-open fallback"
```

---

## Task 3: `AI_SERVICE_URL` no env do core-finance-service

**Files:**
- Modify: `core-finance-service/src/config/env.ts`
- Modify: `core-finance-service/jest.setup.ts`

- [ ] **Step 1: Adicionar AI_SERVICE_URL ao env schema**

Em `core-finance-service/src/config/env.ts`, adicionar dentro do objeto `envSchema`:

```typescript
// Adicionar após a linha de BILLING_SERVICE_URL:
AI_SERVICE_URL: z.string().url().default('http://localhost:3004'),
```

O arquivo após a edição deve ter o objeto assim (apenas a linha adicionada mostrada em contexto):

```typescript
const envSchema = z.object({
  // ... linhas existentes ...
  BILLING_SERVICE_URL: z.string().url().default('http://localhost:3003'),
  AUTH_SERVICE_URL: z.string().url().default('http://localhost:3001'),
  AI_SERVICE_URL: z.string().url().default('http://localhost:3004'),  // nova linha
  GEMINI_API_KEY: z.string().min(1).default('dummykeystring'),
  // ...
});
```

- [ ] **Step 2: Adicionar AI_SERVICE_URL ao jest.setup.ts**

Em `core-finance-service/jest.setup.ts`, adicionar:

```typescript
process.env.AI_SERVICE_URL ??= 'http://localhost:3004';
```

- [ ] **Step 3: Verificar build**

```bash
cd core-finance-service && npm run build
```

Esperado: zero erros

- [ ] **Step 4: Commit**

```bash
cd core-finance-service
git add src/config/env.ts jest.setup.ts
git commit -m "feat(core-finance-service): add AI_SERVICE_URL env var"
```

---

## Task 4: Migrar `transaction.service.ts` para usar `AiServiceClient`

**Files:**
- Modify: `core-finance-service/src/modules/transactions/transaction.service.ts`

- [ ] **Step 1: Atualizar imports no topo do arquivo**

Localizar as linhas de import existentes (linhas 1-11 do arquivo) e substituir o bloco de imports:

```typescript
// ANTES — remover:
import { TransactionAIService, type ExistingCategory, type ExtractedTransaction } from './transactions.ai.service';

// DEPOIS — adicionar nos imports:
import type { ExistingCategory, ExtractedTransaction } from './transactions.ai.service';
import { aiServiceClient } from '../../lib/ai-service.client';
```

O resultado final do bloco de imports deve ser:

```typescript
import { Prisma, TransactionStatus, TransactionType } from '@prisma/client';
import { z } from 'zod';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { FileParser } from '../../lib/file-parser';
import { prisma } from '../../lib/prisma';
import { aiServiceClient } from '../../lib/ai-service.client';
import { CategoryService } from '../categories/category.service';
import { InvoiceParserService } from '../invoices/invoice.parser.service';
import type { ExistingCategory, ExtractedTransaction } from './transactions.ai.service';
import type { listTransactionsSchema, transactionSchema, updateTransactionSchema } from './transaction.schema';
```

- [ ] **Step 2: Remover o campo `aiService` da classe**

Localizar dentro da classe `TransactionService` (por volta da linha 57):

```typescript
// REMOVER esta linha:
private readonly aiService = new TransactionAIService();
```

O bloco de campos da classe deve ficar apenas:

```typescript
export class TransactionService {
  private readonly parserService = new InvoiceParserService();
  private readonly categoryService = new CategoryService();
```

- [ ] **Step 3: Substituir chamadas em `processUpload`**

Localizar as linhas do método `processUpload` (por volta de linhas 479-496):

```typescript
// ANTES:
if (extractedTransactions.length === 0) {
  const text = await FileParser.extractTextFromBuffer(buffer, filename);
  extractedTransactions = await this.aiService.extractTransactionsFromText(text);
  extractedTransactions = extractedTransactions.map((transaction) => ({
    ...transaction,
    amount: Math.round(transaction.amount * 100),
  }));
  log.debug({ count: extractedTransactions.length }, 'Transactions extracted via AI');
}

const categories = await this.categoryService.findAll(userId);

const categorized = await this.aiService.categorizeTransactionsBatch(
  extractedTransactions,
  userId,
  null,
  categories,
);
```

Substituir por:

```typescript
// DEPOIS:
if (extractedTransactions.length === 0) {
  const text = await FileParser.extractTextFromBuffer(buffer, filename);
  extractedTransactions = await aiServiceClient.extractTransactions(text);
  extractedTransactions = extractedTransactions.map((transaction) => ({
    ...transaction,
    amount: Math.round(transaction.amount * 100),
  }));
  log.debug({ count: extractedTransactions.length }, 'Transactions extracted via AI');
}

const categories = await this.categoryService.findAll(userId);

const categorized = await aiServiceClient.categorize(
  userId,
  extractedTransactions,
  categories,
);
```

- [ ] **Step 4: Verificar build**

```bash
cd core-finance-service && npm run build
```

Esperado: zero erros TypeScript. Se houver erro de tipo em `categorized` (o retorno de `aiServiceClient.categorize` é `AiCategorizedResult[]` enquanto o código posterior espera `CategorizedResult[]`), verificar se os campos usados nas linhas seguintes (`categoryId`, `categoryName`, `subCategoryId`, `subCategoryName`, `amount`, `date`, `description`) estão todos presentes em `AiCategorizedResult` — estão, pois ambas as interfaces têm os mesmos campos.

- [ ] **Step 5: Rodar testes do core-finance-service**

```bash
cd core-finance-service && npm test
```

Esperado: todos os testes existentes passando (não há `transaction.service.test.ts`, então nenhum teste usa mocks de `aiService`)

- [ ] **Step 6: Commit**

```bash
cd core-finance-service
git add src/modules/transactions/transaction.service.ts
git commit -m "feat(core-finance-service): replace TransactionAIService with AiServiceClient"
```

---

## Task 5: Worker `billing.plan_updated` no core-finance-service

**Files:**
- Create: `core-finance-service/src/workers/billing-events.worker.ts`
- Create: `core-finance-service/src/workers/billing-events.worker.test.ts`
- Modify: `core-finance-service/jest.config.js`

- [ ] **Step 1: Excluir workers da coleta de cobertura**

Em `core-finance-service/jest.config.js`, adicionar ao array `collectCoverageFrom`:

```javascript
// Adicionar após a linha '!src/**/*.controller.ts':
'!src/workers/**',
```

O array final deve incluir:
```javascript
collectCoverageFrom: [
  'src/**/*.ts',
  '!src/**/*.d.ts',
  '!src/app.ts',
  '!src/server.ts',
  '!src/config/**',
  '!src/lib/prisma.ts',
  '!src/lib/redis.ts',
  '!src/types/**',
  '!src/**/*.schema.ts',
  '!src/**/*.routes.ts',
  '!src/**/*.controller.ts',
  '!src/workers/**',   // nova linha
],
```

- [ ] **Step 2: Escrever o teste que falha**

Criar `core-finance-service/src/workers/billing-events.worker.test.ts`:

```typescript
jest.mock('../lib/redis', () => ({
  redis: {
    xgroup: jest.fn(),
    xreadgroup: jest.fn(),
    xack: jest.fn(),
  },
}));

jest.mock('../lib/billing-service.client', () => ({
  billingFeatureGateClient: {
    invalidateCache: jest.fn(),
  },
}));

import { redis } from '../lib/redis';
import { billingFeatureGateClient } from '../lib/billing-service.client';
import { processBillingEvent } from './billing-events.worker';

describe('processBillingEvent', () => {
  beforeEach(() => jest.resetAllMocks());

  it('invalida o cache do userId quando mensagem é válida', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);
    (billingFeatureGateClient.invalidateCache as jest.Mock).mockResolvedValue(undefined);

    await processBillingEvent('msg-1', ['userId', 'user-abc', 'newPlanType', 'PRO', 'publishedAt', '2026-05-24T00:00:00Z']);

    expect(billingFeatureGateClient.invalidateCache).toHaveBeenCalledWith('user-abc');
    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'core-finance-billing-events', 'msg-1');
  });

  it('faz xack mesmo quando invalidateCache lança erro', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);
    (billingFeatureGateClient.invalidateCache as jest.Mock).mockRejectedValue(new Error('Redis down'));

    await processBillingEvent('msg-2', ['userId', 'user-xyz', 'newPlanType', 'FREE']);

    expect(billingFeatureGateClient.invalidateCache).toHaveBeenCalledWith('user-xyz');
    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'core-finance-billing-events', 'msg-2');
  });

  it('faz xack e pula quando userId ausente na mensagem', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);

    await processBillingEvent('msg-3', ['newPlanType', 'PRO']);

    expect(billingFeatureGateClient.invalidateCache).not.toHaveBeenCalled();
    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'core-finance-billing-events', 'msg-3');
  });
});
```

- [ ] **Step 3: Rodar o teste para confirmar que falha**

```bash
cd core-finance-service && npx jest src/workers/billing-events.worker.test.ts
```

Esperado: FAIL com `Cannot find module './billing-events.worker'`

- [ ] **Step 4: Criar billing-events.worker.ts**

Criar `core-finance-service/src/workers/billing-events.worker.ts`:

```typescript
import { billingFeatureGateClient } from '../lib/billing-service.client';
import { redis } from '../lib/redis';

const STREAM = 'billing.plan_updated';
const CONSUMER_GROUP = 'core-finance-billing-events';
const CONSUMER_NAME = `core-finance-worker-${process.pid}`;
const BLOCK_MS = 5000;

export async function startBillingEventsWorker(): Promise<void> {
  try {
    await redis.xgroup('CREATE', STREAM, CONSUMER_GROUP, '$', 'MKSTREAM');
    console.info(`[BillingEventsWorker:core] Consumer group '${CONSUMER_GROUP}' created on '${STREAM}'`);
  } catch (err: any) {
    if (!err.message?.includes('BUSYGROUP')) {
      console.warn(`[BillingEventsWorker:core] xgroup CREATE warning: ${err.message}`);
    }
  }

  console.info(`[BillingEventsWorker:core] Started | stream=${STREAM} group=${CONSUMER_GROUP} consumer=${CONSUMER_NAME}`);

  while (true) {
    try {
      const response = (await redis.xreadgroup(
        'GROUP',
        CONSUMER_GROUP,
        CONSUMER_NAME,
        'COUNT',
        '10',
        'BLOCK',
        BLOCK_MS,
        'STREAMS',
        STREAM,
        '>',
      )) as Array<[string, Array<[string, string[]]>]> | null;

      if (!response || response.length === 0) continue;

      const [, messages] = response[0];

      for (const [messageId, fields] of messages) {
        await processBillingEvent(messageId, fields);
      }
    } catch (err: any) {
      if (err.message?.includes('NOGROUP')) {
        try {
          await redis.xgroup('CREATE', STREAM, CONSUMER_GROUP, '$', 'MKSTREAM');
        } catch {
          // ignora BUSYGROUP
        }
      } else {
        console.error(
          '[BillingEventsWorker:core] Erro no loop:',
          err instanceof Error ? err.message : String(err),
        );
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }
}

export async function processBillingEvent(messageId: string, fields: string[]): Promise<void> {
  const parsed = parseFields(fields);
  const userId = parsed['userId'];

  if (!userId) {
    console.warn('[BillingEventsWorker:core] Mensagem sem userId, ignorando', messageId);
    await redis.xack(STREAM, CONSUMER_GROUP, messageId);
    return;
  }

  try {
    await billingFeatureGateClient.invalidateCache(userId);
    console.info(`[BillingEventsWorker:core] Cache invalidado userId=${userId}`);
  } catch (err) {
    console.error(
      '[BillingEventsWorker:core] Falha ao invalidar cache:',
      err instanceof Error ? err.message : String(err),
    );
  }

  await redis.xack(STREAM, CONSUMER_GROUP, messageId);
}

function parseFields(fields: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i + 1 < fields.length; i += 2) {
    result[fields[i]] = fields[i + 1];
  }
  return result;
}
```

- [ ] **Step 5: Rodar o teste para confirmar que passa**

```bash
cd core-finance-service && npx jest src/workers/billing-events.worker.test.ts
```

Esperado: 3 testes PASS

- [ ] **Step 6: Rodar todos os testes do core-finance-service**

```bash
cd core-finance-service && npm test
```

Esperado: todos os testes passando

- [ ] **Step 7: Commit**

```bash
cd core-finance-service
git add jest.config.js src/workers/billing-events.worker.ts src/workers/billing-events.worker.test.ts
git commit -m "feat(core-finance-service): add billing.plan_updated consumer worker"
```

---

## Task 6: Iniciar worker em `core-finance-service/src/server.ts`

**Files:**
- Modify: `core-finance-service/src/server.ts`

- [ ] **Step 1: Atualizar server.ts**

Substituir o conteúdo atual de `core-finance-service/src/server.ts`:

```typescript
// ANTES (conteúdo atual):
import { app } from './app';
import { env } from './config/env';

async function bootstrap() {
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`HTTP Server running on http://localhost:${env.PORT}`);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

bootstrap();
```

Substituir por:

```typescript
import { app } from './app';
import { env } from './config/env';
import { startBillingEventsWorker } from './workers/billing-events.worker';

async function bootstrap() {
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`HTTP Server running on http://localhost:${env.PORT}`);

    if (env.NODE_ENV !== 'test') {
      startBillingEventsWorker().catch((err) => {
        app.log.error({ err }, '[BillingEventsWorker:core] Worker crashed unexpectedly');
      });
    }
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

bootstrap();
```

- [ ] **Step 2: Verificar build**

```bash
cd core-finance-service && npm run build
```

Esperado: zero erros TypeScript

- [ ] **Step 3: Commit**

```bash
cd core-finance-service
git add src/server.ts
git commit -m "feat(core-finance-service): start billing events worker on server boot"
```

---

## Task 7: `plan-cache.ts` no auth-service

**Files:**
- Create: `auth-service/src/lib/plan-cache.ts`
- Create: `auth-service/src/lib/plan-cache.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

Criar `auth-service/src/lib/plan-cache.test.ts`:

```typescript
jest.mock('./redis', () => ({
  redis: {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  },
}));

import { redis } from './redis';
import { getPlanFromCache, setPlanInCache, invalidatePlanCache } from './plan-cache';
import type { CurrentPlanInfo } from '../modules/auth/current-plan';

const freePlan: CurrentPlanInfo = {
  planType: 'FREE' as any,
  effectivePlanType: 'FREE' as any,
  planName: 'Gratuito',
  status: 'ACTIVE' as any,
  features: [{ featureKey: 'transactions_per_month', limit: 50 }],
  hadTrial: false,
  trialEndsAt: null,
  daysLeftInTrial: null,
  isFamilyMember: false,
  familyGroupId: null,
  isFamilyOwner: false,
};

describe('plan-cache', () => {
  beforeEach(() => jest.resetAllMocks());

  describe('getPlanFromCache', () => {
    it('retorna null quando não há entrada no cache', async () => {
      (redis.get as jest.Mock).mockResolvedValue(null);

      const result = await getPlanFromCache('user-1');

      expect(result).toBeNull();
      expect(redis.get).toHaveBeenCalledWith('auth:plan:user-1');
    });

    it('retorna objeto parseado quando há entrada no cache', async () => {
      (redis.get as jest.Mock).mockResolvedValue(JSON.stringify(freePlan));

      const result = await getPlanFromCache('user-1');

      expect(result).toEqual(freePlan);
    });
  });

  describe('setPlanInCache', () => {
    it('armazena o plano serializado com TTL de 120 segundos', async () => {
      (redis.set as jest.Mock).mockResolvedValue('OK');

      await setPlanInCache('user-1', freePlan);

      expect(redis.set).toHaveBeenCalledWith(
        'auth:plan:user-1',
        JSON.stringify(freePlan),
        'EX',
        120,
      );
    });
  });

  describe('invalidatePlanCache', () => {
    it('deleta a chave do cache', async () => {
      (redis.del as jest.Mock).mockResolvedValue(1);

      await invalidatePlanCache('user-1');

      expect(redis.del).toHaveBeenCalledWith('auth:plan:user-1');
    });
  });
});
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

```bash
cd auth-service && npx jest src/lib/plan-cache.test.ts
```

Esperado: FAIL com `Cannot find module './plan-cache'`

- [ ] **Step 3: Criar plan-cache.ts**

Criar `auth-service/src/lib/plan-cache.ts`:

```typescript
import type { CurrentPlanInfo } from '../modules/auth/current-plan';
import { redis } from './redis';

const CACHE_TTL_SECONDS = 120;

function cacheKey(userId: string): string {
  return `auth:plan:${userId}`;
}

export async function getPlanFromCache(userId: string): Promise<CurrentPlanInfo | null> {
  const cached = await redis.get(cacheKey(userId));
  if (!cached) return null;
  return JSON.parse(cached) as CurrentPlanInfo;
}

export async function setPlanInCache(userId: string, plan: CurrentPlanInfo): Promise<void> {
  await redis.set(cacheKey(userId), JSON.stringify(plan), 'EX', CACHE_TTL_SECONDS);
}

export async function invalidatePlanCache(userId: string): Promise<void> {
  await redis.del(cacheKey(userId));
}
```

- [ ] **Step 4: Rodar o teste para confirmar que passa**

```bash
cd auth-service && npx jest src/lib/plan-cache.test.ts
```

Esperado: 4 testes PASS

- [ ] **Step 5: Commit**

```bash
cd auth-service
git add src/lib/plan-cache.ts src/lib/plan-cache.test.ts
git commit -m "feat(auth-service): add Redis plan cache (TTL 120s)"
```

---

## Task 8: Adicionar cache em `auth-service/src/modules/auth/current-plan.ts`

**Files:**
- Modify: `auth-service/src/modules/auth/current-plan.ts`

- [ ] **Step 1: Refatorar current-plan.ts para usar cache**

O arquivo atual tem a função `getCurrentPlanInfo` com múltiplas saídas. Substituir o conteúdo do arquivo mantendo toda a lógica existente, apenas adicionando o cache wrapper:

```typescript
import { FamilyMemberStatus, PlanType, SubscriptionStatus } from '../../generated/billing-client';
import { billingPrisma } from '../../lib/billing-prisma';
import { getPlanFromCache, setPlanInCache } from '../../lib/plan-cache';

type PlanFeatureInfo = {
  featureKey: string;
  limit: number | null;
};

export type CurrentPlanInfo = {
  planType: PlanType;
  effectivePlanType: PlanType;
  planName: string;
  status: SubscriptionStatus;
  features: PlanFeatureInfo[];
  hadTrial: boolean;
  trialEndsAt: string | null;
  daysLeftInTrial: number | null;
  isFamilyMember: boolean;
  familyGroupId: string | null;
  isFamilyOwner: boolean;
};

function getDaysLeftInTrial(trialEndsAt: Date | null): number | null {
  if (!trialEndsAt) {
    return null;
  }

  return Math.max(0, Math.ceil((trialEndsAt.getTime() - Date.now()) / 86_400_000));
}

function buildFreeFallback(overrides?: Partial<CurrentPlanInfo>): CurrentPlanInfo {
  return {
    planType: PlanType.FREE,
    effectivePlanType: PlanType.FREE,
    planName: 'Gratuito',
    status: SubscriptionStatus.ACTIVE,
    features: [
      { featureKey: 'transactions_per_month', limit: 50 },
      { featureKey: 'budgets_active', limit: 3 },
    ],
    hadTrial: false,
    trialEndsAt: null,
    daysLeftInTrial: null,
    isFamilyMember: false,
    familyGroupId: null,
    isFamilyOwner: false,
    ...overrides,
  };
}

async function applyFamilyAccess(userId: string, baseInfo: CurrentPlanInfo): Promise<CurrentPlanInfo> {
  const [membership, ownedGroup] = await Promise.all([
    billingPrisma.familyMember.findUnique({
      where: { userId },
      include: { familyGroup: true },
    }),
    billingPrisma.familyGroup.findUnique({
      where: { ownerId: userId },
      select: { id: true },
    }),
  ]);

  const ownerSubscription = membership
    ? await billingPrisma.userSubscription.findUnique({
        where: { userId: membership.familyGroup.ownerId },
        include: { plan: { include: { features: true } } },
      })
    : null;

  const inheritedFamilyPlan =
    membership?.status === FamilyMemberStatus.ACTIVE &&
    ownerSubscription?.plan.type === PlanType.FAMILY;

  if (!inheritedFamilyPlan || !membership || !ownerSubscription) {
    return {
      ...baseInfo,
      isFamilyOwner: Boolean(ownedGroup),
    };
  }

  return {
    ...baseInfo,
    effectivePlanType: PlanType.FAMILY,
    features: ownerSubscription.plan.features
      .filter((feature) => feature.featureKey !== 'family_members')
      .map((feature) => ({
        featureKey: feature.featureKey,
        limit: feature.limit,
      })),
    isFamilyMember: true,
    familyGroupId: membership.familyGroupId,
    isFamilyOwner: Boolean(ownedGroup),
  };
}

async function fetchCurrentPlanFromDb(userId: string): Promise<CurrentPlanInfo> {
  const subscription = await billingPrisma.userSubscription.findUnique({
    where: { userId },
    include: {
      plan: {
        include: {
          features: true,
        },
      },
    },
  });

  if (!subscription) {
    return applyFamilyAccess(userId, buildFreeFallback());
  }

  const trialEndsAt = subscription.trialEndsAt;
  const isExpiredTrial =
    subscription.status === SubscriptionStatus.TRIAL &&
    trialEndsAt !== null &&
    trialEndsAt < new Date();

  if (isExpiredTrial) {
    return applyFamilyAccess(
      userId,
      buildFreeFallback({
        hadTrial: subscription.hadTrial,
      }),
    );
  }

  const currentPlan: CurrentPlanInfo = {
    planType: subscription.plan.type,
    effectivePlanType: subscription.plan.type,
    planName: subscription.plan.name,
    status: subscription.status,
    features: subscription.plan.features.map((feature) => ({
      featureKey: feature.featureKey,
      limit: feature.limit,
    })),
    hadTrial: subscription.hadTrial,
    trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
    daysLeftInTrial:
      subscription.status === SubscriptionStatus.TRIAL
        ? getDaysLeftInTrial(subscription.trialEndsAt)
        : null,
    isFamilyMember: false,
    familyGroupId: null,
    isFamilyOwner: false,
  };

  if (subscription.plan.type !== PlanType.FREE) {
    const ownedGroup = await billingPrisma.familyGroup.findUnique({
      where: { ownerId: userId },
      select: { id: true },
    });

    return {
      ...currentPlan,
      isFamilyOwner: Boolean(ownedGroup),
    };
  }

  return applyFamilyAccess(userId, currentPlan);
}

export async function getCurrentPlanInfo(userId: string): Promise<CurrentPlanInfo> {
  const cached = await getPlanFromCache(userId);
  if (cached) return cached;

  const plan = await fetchCurrentPlanFromDb(userId);
  await setPlanInCache(userId, plan);
  return plan;
}
```

- [ ] **Step 2: Verificar build**

```bash
cd auth-service && npm run build
```

Esperado: zero erros TypeScript

- [ ] **Step 3: Rodar testes do auth-service**

```bash
cd auth-service && npm test
```

Esperado: todos os testes existentes passando. Se algum teste de `current-plan` mockar `billingPrisma`, ele continuará funcionando pois `fetchCurrentPlanFromDb` usa as mesmas chamadas. Se algum teste não mockar `redis`, ele precisa de:

```typescript
// Adicionar no topo dos arquivos de teste afetados (se necessário):
jest.mock('../../lib/plan-cache', () => ({
  getPlanFromCache: jest.fn().mockResolvedValue(null),
  setPlanInCache: jest.fn().mockResolvedValue(undefined),
}));
```

- [ ] **Step 4: Commit**

```bash
cd auth-service
git add src/modules/auth/current-plan.ts
git commit -m "feat(auth-service): wrap getCurrentPlanInfo with Redis cache (TTL 120s)"
```

---

## Task 9: Worker `billing.plan_updated` no auth-service

**Files:**
- Create: `auth-service/src/workers/billing-events.worker.ts`
- Create: `auth-service/src/workers/billing-events.worker.test.ts`
- Modify: `auth-service/jest.config.js`

- [ ] **Step 1: Excluir workers da coleta de cobertura**

Em `auth-service/jest.config.js`, adicionar ao array `collectCoverageFrom`:

```javascript
// Adicionar após a linha '!src/**/*.controller.ts':
'!src/workers/**',
```

O array final deve incluir:
```javascript
collectCoverageFrom: [
  'src/**/*.ts',
  '!src/**/*.d.ts',
  '!src/app.ts',
  '!src/server.ts',
  '!src/config/**',
  '!src/generated/**',
  '!src/lib/billing-prisma.ts',
  '!src/lib/logger-instance.ts',
  '!src/lib/prisma.ts',
  '!src/lib/redis.ts',
  '!src/types/**',
  '!src/**/*.schema.ts',
  '!src/**/*.routes.ts',
  '!src/**/*.controller.ts',
  '!src/workers/**',   // nova linha
],
```

- [ ] **Step 2: Escrever o teste que falha**

Criar `auth-service/src/workers/billing-events.worker.test.ts`:

```typescript
jest.mock('../lib/redis', () => ({
  redis: {
    xgroup: jest.fn(),
    xreadgroup: jest.fn(),
    xack: jest.fn(),
  },
}));

jest.mock('../lib/plan-cache', () => ({
  invalidatePlanCache: jest.fn(),
}));

import { redis } from '../lib/redis';
import { invalidatePlanCache } from '../lib/plan-cache';
import { processBillingEvent } from './billing-events.worker';

describe('processBillingEvent (auth-service)', () => {
  beforeEach(() => jest.resetAllMocks());

  it('invalida o cache do plano para userId válido', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);
    (invalidatePlanCache as jest.Mock).mockResolvedValue(undefined);

    await processBillingEvent('msg-1', ['userId', 'user-abc', 'newPlanType', 'PRO']);

    expect(invalidatePlanCache).toHaveBeenCalledWith('user-abc');
    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'auth-service-billing-events', 'msg-1');
  });

  it('faz xack mesmo quando invalidatePlanCache lança erro', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);
    (invalidatePlanCache as jest.Mock).mockRejectedValue(new Error('Redis error'));

    await processBillingEvent('msg-2', ['userId', 'user-xyz', 'newPlanType', 'FREE']);

    expect(invalidatePlanCache).toHaveBeenCalledWith('user-xyz');
    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'auth-service-billing-events', 'msg-2');
  });

  it('pula invalidação e faz xack quando userId está ausente', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);

    await processBillingEvent('msg-3', ['newPlanType', 'PRO']);

    expect(invalidatePlanCache).not.toHaveBeenCalled();
    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'auth-service-billing-events', 'msg-3');
  });
});
```

- [ ] **Step 3: Rodar o teste para confirmar que falha**

```bash
cd auth-service && npx jest src/workers/billing-events.worker.test.ts
```

Esperado: FAIL com `Cannot find module './billing-events.worker'`

- [ ] **Step 4: Criar billing-events.worker.ts**

Criar `auth-service/src/workers/billing-events.worker.ts`:

```typescript
import { invalidatePlanCache } from '../lib/plan-cache';
import { redis } from '../lib/redis';

const STREAM = 'billing.plan_updated';
const CONSUMER_GROUP = 'auth-service-billing-events';
const CONSUMER_NAME = `auth-worker-${process.pid}`;
const BLOCK_MS = 5000;

export async function startBillingEventsWorker(): Promise<void> {
  try {
    await redis.xgroup('CREATE', STREAM, CONSUMER_GROUP, '$', 'MKSTREAM');
    console.info(`[BillingEventsWorker:auth] Consumer group '${CONSUMER_GROUP}' created on '${STREAM}'`);
  } catch (err: any) {
    if (!err.message?.includes('BUSYGROUP')) {
      console.warn(`[BillingEventsWorker:auth] xgroup CREATE warning: ${err.message}`);
    }
  }

  console.info(`[BillingEventsWorker:auth] Started | stream=${STREAM} group=${CONSUMER_GROUP} consumer=${CONSUMER_NAME}`);

  while (true) {
    try {
      const response = (await redis.xreadgroup(
        'GROUP',
        CONSUMER_GROUP,
        CONSUMER_NAME,
        'COUNT',
        '10',
        'BLOCK',
        BLOCK_MS,
        'STREAMS',
        STREAM,
        '>',
      )) as Array<[string, Array<[string, string[]]>]> | null;

      if (!response || response.length === 0) continue;

      const [, messages] = response[0];

      for (const [messageId, fields] of messages) {
        await processBillingEvent(messageId, fields);
      }
    } catch (err: any) {
      if (err.message?.includes('NOGROUP')) {
        try {
          await redis.xgroup('CREATE', STREAM, CONSUMER_GROUP, '$', 'MKSTREAM');
        } catch {
          // ignora BUSYGROUP
        }
      } else {
        console.error(
          '[BillingEventsWorker:auth] Erro no loop:',
          err instanceof Error ? err.message : String(err),
        );
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }
}

export async function processBillingEvent(messageId: string, fields: string[]): Promise<void> {
  const parsed = parseFields(fields);
  const userId = parsed['userId'];

  if (!userId) {
    console.warn('[BillingEventsWorker:auth] Mensagem sem userId, ignorando', messageId);
    await redis.xack(STREAM, CONSUMER_GROUP, messageId);
    return;
  }

  try {
    await invalidatePlanCache(userId);
    console.info(`[BillingEventsWorker:auth] Cache de plano invalidado userId=${userId}`);
  } catch (err) {
    console.error(
      '[BillingEventsWorker:auth] Falha ao invalidar cache:',
      err instanceof Error ? err.message : String(err),
    );
  }

  await redis.xack(STREAM, CONSUMER_GROUP, messageId);
}

function parseFields(fields: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i + 1 < fields.length; i += 2) {
    result[fields[i]] = fields[i + 1];
  }
  return result;
}
```

- [ ] **Step 5: Rodar o teste para confirmar que passa**

```bash
cd auth-service && npx jest src/workers/billing-events.worker.test.ts
```

Esperado: 3 testes PASS

- [ ] **Step 6: Rodar todos os testes do auth-service**

```bash
cd auth-service && npm test
```

Esperado: todos os testes passando

- [ ] **Step 7: Commit**

```bash
cd auth-service
git add jest.config.js src/workers/billing-events.worker.ts src/workers/billing-events.worker.test.ts
git commit -m "feat(auth-service): add billing.plan_updated consumer worker"
```

---

## Task 10: Iniciar worker em `auth-service/src/server.ts`

**Files:**
- Modify: `auth-service/src/server.ts`

- [ ] **Step 1: Atualizar server.ts**

Substituir o conteúdo atual de `auth-service/src/server.ts`:

```typescript
// ANTES (conteúdo atual):
import { app } from './app';
import { env } from './config/env';

async function bootstrap() {
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`HTTP Server running on http://localhost:${env.PORT}`);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

bootstrap();
```

Substituir por:

```typescript
import { app } from './app';
import { env } from './config/env';
import { startBillingEventsWorker } from './workers/billing-events.worker';

async function bootstrap() {
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`HTTP Server running on http://localhost:${env.PORT}`);

    if (env.NODE_ENV !== 'test') {
      startBillingEventsWorker().catch((err) => {
        app.log.error({ err }, '[BillingEventsWorker:auth] Worker crashed unexpectedly');
      });
    }
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

bootstrap();
```

- [ ] **Step 2: Verificar build**

```bash
cd auth-service && npm run build
```

Esperado: zero erros TypeScript

- [ ] **Step 3: Commit**

```bash
cd auth-service
git add src/server.ts
git commit -m "feat(auth-service): start billing events worker on server boot"
```

---

## Task 11: `nginx/nginx.conf`

**Files:**
- Create: `nginx/nginx.conf`

- [ ] **Step 1: Criar diretório nginx**

```bash
mkdir nginx
```

- [ ] **Step 2: Criar nginx.conf**

Criar `nginx/nginx.conf`:

```nginx
upstream auth {
  server auth-service:3001;
}

upstream billing {
  server billing-service:3003;
}

upstream core {
  server core-finance-service:3002;
}

upstream wealth {
  server wealth-service:3005;
}

server {
  listen 80;

  location /health {
    return 200 '{"status":"ok"}';
    add_header Content-Type application/json;
  }

  location /auth/ {
    proxy_pass http://auth;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location /me/ {
    proxy_pass http://auth;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location /plans {
    proxy_pass http://billing;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location /subscriptions/ {
    proxy_pass http://billing;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location /transactions/ {
    proxy_pass http://core;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location /categories/ {
    proxy_pass http://core;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location /budgets/ {
    proxy_pass http://core;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location /invoices/ {
    proxy_pass http://core;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location /analytics/ {
    proxy_pass http://core;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location /imported-files/ {
    proxy_pass http://core;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location /investments/ {
    proxy_pass http://wealth;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location /financings/ {
    proxy_pass http://wealth;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location /institutions/ {
    proxy_pass http://wealth;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add nginx/nginx.conf
git commit -m "feat(nginx): add nginx.conf routing all service domains"
```

---

## Task 12: `nginx/docker-compose.yml`

**Files:**
- Create: `nginx/docker-compose.yml`

- [ ] **Step 1: Criar docker-compose.yml**

Criar `nginx/docker-compose.yml`:

```yaml
version: '3.9'

# Gateway nginx — porta 9000:80
# Pré-requisito: docker network create finwise_net
# Subir com: docker-compose up -d (dentro de nginx/)
# Os outros serviços devem estar rodando na mesma rede finwise_net.
# Os nomes dos containers upstream são resolvidos pelo Docker DNS da rede finwise_net.
# Se os serviços usam docker-compose padrão (sem container_name), o hostname
# dentro da rede é o nome do serviço declarado no docker-compose de cada projeto.

services:
  nginx:
    image: nginx:1.27-alpine
    ports:
      - '9000:80'
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
    networks:
      - finwise_net
    restart: unless-stopped
    healthcheck:
      test: ['CMD', 'wget', '-qO-', 'http://localhost/health']
      interval: 30s
      timeout: 5s
      retries: 3

networks:
  finwise_net:
    external: true
    # Criar externamente se não existir: docker network create finwise_net
```

> **Nota sobre hostnames:** Os upstream names `auth-service`, `billing-service`, `core-finance-service`, `wealth-service` devem corresponder ao `container_name` ou ao nome do servico dentro da rede Docker `finwise_net`. Se cada servico foi iniciado via `docker-compose up` no seu proprio diretorio sem `container_name` explicito, o hostname e resolvido pelo nome do servico definido em cada compose. No estado atual, o gateway precisa subir mesmo quando esses hostnames nao resolvem; nessas rotas o comportamento esperado passa a ser `502`, enquanto rotas nao migradas continuam fazendo fallback para o monolito em `host.docker.internal:3333`.

- [ ] **Step 2: Commit**

```bash
git add nginx/docker-compose.yml
git commit -m "feat(nginx): add docker-compose.yml for nginx gateway on port 9000"
```

---

## Task 13: Atualizar `MIGRATION.md`

**Files:**
- Modify: `backend/MIGRATION.md`

- [ ] **Step 1: Marcar itens concluídos**

Em `backend/MIGRATION.md`, na seção **Fase 2**, marcar como `[x]`:

```markdown
- [x] Consumidores de `billing.plan_updated` em `auth-service` e `core-finance-service`
```

Na seção **Fase 3**, marcar como `[x]`:

```markdown
- [x] Comunicação assíncrona core → `ai-service` para categorização (integrar core-finance-service com os streams do ai-service)
```

Na seção **Referência de Portas**, atualizar a linha do nginx:

```markdown
| nginx (gateway) | 9000 | — |
```

Adicionar ao final da seção **Fase 3**, logo após os itens existentes:

```markdown
- [x] nginx gateway porta 9000 criado (`nginx/docker-compose.yml` + `nginx/nginx.conf`)
```

- [ ] **Step 2: Verificar se o arquivo ficou correto**

Ler as linhas relevantes de `backend/MIGRATION.md` para confirmar as marcações.

- [ ] **Step 3: Commit**

```bash
cd backend  # ou do root do projeto
git add MIGRATION.md
git commit -m "docs(migration): mark services integration tasks as complete"
```

---

## Checklist de Validação Final

Após todas as tasks:

- [ ] `cd ai-service && npm test` — 23+ testes passando
- [ ] `cd core-finance-service && npm test` — todos passando (incluindo novos testes de `ai-service.client` e `billing-events.worker`)
- [ ] `cd auth-service && npm test` — todos passando (incluindo novos testes de `plan-cache` e `billing-events.worker`)
- [ ] `cd core-finance-service && npm run build` — zero erros
- [ ] `cd auth-service && npm run build` — zero erros
- [ ] `cd ai-service && npm run build` — zero erros
- [ ] Arquivo `nginx/nginx.conf` existe e é válido
- [ ] Arquivo `nginx/docker-compose.yml` existe com porta 9000
- [ ] `backend/MIGRATION.md` atualizado com os itens marcados
