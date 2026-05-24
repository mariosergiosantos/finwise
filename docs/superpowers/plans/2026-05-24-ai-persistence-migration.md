# AI Persistence Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remover `AiInsight`, `CompanyIntelligence` e `TransactionCache` do `core_db` migrando toda persistência de IA para o `ai_db` (ai-service).

**Architecture:** `invoice.service.ts` e `analytics.service.ts` atualmente acessam diretamente tabelas de IA no `core_db`. Após a migração, essas operações passam pelo `aiServiceClient` (HTTP interno), e o `ai-service` é o único detentor dessas tabelas. Novos modelos e endpoints são adicionados ao `ai-service` antes de remover os modelos do `core-finance-service`.

**Tech Stack:** TypeScript, Fastify 5, Prisma 7, Zod, Jest, Node 18+ fetch nativo.

**Serviços afetados:**
- `C:\Users\mario\projetos\financas\core-finance-service\` — remove modelos, migra services
- `C:\Users\mario\projetos\financas\ai-service\` — adiciona `FinancialInsight` + endpoints

**Restrição:** NÃO modificar `C:\Users\mario\projetos\financas\backend\` (monolito).

---

## Mapeamento de Arquivos

| Ação | Arquivo |
|---|---|
| Modificar | `core-finance-service/src/lib/ai-service.client.ts` |
| Modificar | `core-finance-service/src/lib/ai-service.client.test.ts` |
| Modificar | `core-finance-service/src/modules/transactions/transaction.service.ts` |
| Criar | `core-finance-service/src/modules/invoices/invoice.service.test.ts` |
| Modificar | `core-finance-service/src/modules/invoices/invoice.service.ts` |
| Deletar | `core-finance-service/src/modules/transactions/transactions.ai.service.ts` |
| Deletar | `core-finance-service/src/lib/transaction-cache.service.ts` |
| Modificar | `core-finance-service/prisma/schema.prisma` |
| Criar | `ai-service/prisma/migrations/<timestamp>_add_financial_insight/migration.sql` |
| Modificar | `ai-service/prisma/schema.prisma` |
| Criar | `ai-service/src/modules/financial-insights/financial-insight.schema.ts` |
| Criar | `ai-service/src/modules/financial-insights/financial-insight.service.ts` |
| Criar | `ai-service/src/modules/financial-insights/financial-insight.service.test.ts` |
| Criar | `ai-service/src/modules/financial-insights/financial-insight.controller.ts` |
| Criar | `ai-service/src/modules/financial-insights/financial-insight.routes.ts` |
| Modificar | `ai-service/src/app.ts` |
| Criar | `core-finance-service/src/modules/analytics/analytics.service.test.ts` |
| Modificar | `core-finance-service/src/modules/analytics/analytics.service.ts` |
| Modificar | `backend/MIGRATION.md` |

---

### Task 1: Adicionar type aliases em ai-service.client.ts e corrigir imports em transaction.service.ts

`transaction.service.ts` importa `ExistingCategory` e `ExtractedTransaction` de `transactions.ai.service.ts`, que será deletado na Task 3. Esses tipos já existem em `ai-service.client.ts` sob outros nomes — adicionamos aliases para manter compatibilidade.

**Files:**
- Modify: `core-finance-service/src/lib/ai-service.client.ts`
- Modify: `core-finance-service/src/modules/transactions/transaction.service.ts`

- [ ] **Step 1: Adicionar type aliases ao final de ai-service.client.ts**

Abra `core-finance-service/src/lib/ai-service.client.ts`. Após a última linha do arquivo (`export const aiServiceClient = ...`), adicione:

```typescript
// Aliases de compatibilidade para módulos que usavam transactions.ai.service.ts
export type ExistingCategory = AiCategory;
export type ExtractedTransaction = AiExtractedTransaction;
```

- [ ] **Step 2: Atualizar import em transaction.service.ts**

Em `core-finance-service/src/modules/transactions/transaction.service.ts`, linha 9, troque:

```typescript
import type { ExistingCategory, ExtractedTransaction } from './transactions.ai.service';
```

por:

```typescript
import type { ExistingCategory, ExtractedTransaction } from '../../lib/ai-service.client';
```

- [ ] **Step 3: Verificar build**

```powershell
cd C:\Users\mario\projetos\financas\core-finance-service
npm run build
```

Esperado: sem erros de TypeScript.

- [ ] **Step 4: Rodar testes existentes**

```powershell
npm test
```

Esperado: 11 testes passando.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/ai-service.client.ts src/modules/transactions/transaction.service.ts
git commit -m "refactor(core): type aliases ExistingCategory/ExtractedTransaction no ai-service.client"
```

---

### Task 2: Migrar invoice.service.ts para aiServiceClient.categorize()

`invoice.service.ts` usa `TransactionAIService.categorizeTransactionsBatch()` que acessa `CompanyIntelligence` e `TransactionCache` no `core_db`. Após esta task, usa `aiServiceClient.categorize()` que delega ao `ai-service`.

**Files:**
- Create: `core-finance-service/src/modules/invoices/invoice.service.test.ts`
- Modify: `core-finance-service/src/modules/invoices/invoice.service.ts`

- [ ] **Step 1: Criar o arquivo de teste (TDD)**

Crie `core-finance-service/src/modules/invoices/invoice.service.test.ts`:

```typescript
jest.mock('../../lib/ai-service.client', () => ({
  aiServiceClient: {
    categorize: jest.fn(),
  },
}));

jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserConsent: jest.fn(),
}));

jest.mock('../categories/category.service', () => ({
  CategoryService: jest.fn().mockImplementation(() => ({
    findAll: jest.fn(),
  })),
}));

jest.mock('./invoice.parser.service', () => ({
  InvoiceParserService: jest.fn().mockImplementation(() => ({
    parse: jest.fn(),
  })),
}));

import { aiServiceClient } from '../../lib/ai-service.client';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { CategoryService } from '../categories/category.service';
import { InvoiceParserService } from './invoice.parser.service';
import { InvoiceService } from './invoice.service';

describe('InvoiceService', () => {
  let service: InvoiceService;
  let mockParser: jest.Mocked<InstanceType<typeof InvoiceParserService>>;
  let mockCategoryService: jest.Mocked<InstanceType<typeof CategoryService>>;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new InvoiceService();
    mockParser = (service as any).parserService;
    mockCategoryService = (service as any).categoryService;
  });

  it('retorna noTransactions quando parser retorna array vazio', async () => {
    mockParser.parse.mockResolvedValue([]);

    const result = await service.parseInvoice('user-1', Buffer.from(''), 'application/pdf', 'fatura.pdf');

    expect(result).toEqual({ noTransactions: true });
    expect(aiServiceClient.categorize).not.toHaveBeenCalled();
  });

  it('retorna parseError quando parser lança exceção', async () => {
    mockParser.parse.mockRejectedValue(new Error('PDF corrompido'));

    const result = await service.parseInvoice('user-1', Buffer.from(''), 'application/pdf', 'fatura.pdf');

    expect(result).toEqual({ parseError: true, message: 'PDF corrompido' });
  });

  it('chama aiServiceClient.categorize com userId, transações e categorias', async () => {
    const parsed = [{ rawDescription: 'Ifood', rawAmount: 5000, date: '2026-05-01', type: 'expense' as const }];
    const categories = [{ id: 'cat-1', name: 'Alimentação', parent_id: null }];
    const categorized = [{ description: 'Ifood', amount: 5000, date: '2026-05-01', type: 'expense' as const, categoryId: 'cat-1', categoryName: 'Alimentação', subCategoryId: undefined, subCategoryName: 'Restaurantes', confidence: 0.9 }];

    mockParser.parse.mockResolvedValue(parsed);
    mockCategoryService.findAll.mockResolvedValue(categories);
    (aiServiceClient.categorize as jest.Mock).mockResolvedValue(categorized);

    const result = await service.parseInvoice('user-1', Buffer.from(''), 'application/pdf', 'fatura.pdf');

    expect(aiServiceClient.categorize).toHaveBeenCalledWith(
      'user-1',
      [{ description: 'Ifood', amount: 5000, date: '2026-05-01', type: 'expense' }],
      categories,
    );
    expect(result).toEqual({
      fileName: 'fatura.pdf',
      totalFound: 1,
      transactions: [{
        description: 'Ifood',
        amount: 50,
        date: '2026-05-01',
        type: 'expense',
        categoryId: 'cat-1',
        subCategoryId: undefined,
        category: 'Alimentação',
        subCategory: 'Restaurantes',
        confidence: 0.9,
        status: 'review',
        account: 'Importado',
      }],
    });
  });

  it('usa data de hoje quando result.date é undefined', async () => {
    const parsed = [{ rawDescription: 'Mercado', rawAmount: 10000, date: undefined as any, type: 'expense' as const }];
    const categories = [{ id: 'cat-1', name: 'Alimentação', parent_id: null }];
    const categorized = [{ description: 'Mercado', amount: 10000, date: undefined, type: 'expense' as const, categoryId: 'cat-1', categoryName: 'Alimentação', subCategoryId: undefined, subCategoryName: undefined, confidence: 0.8 }];

    mockParser.parse.mockResolvedValue(parsed);
    mockCategoryService.findAll.mockResolvedValue(categories);
    (aiServiceClient.categorize as jest.Mock).mockResolvedValue(categorized);

    const result = await service.parseInvoice('user-1', Buffer.from(''), 'application/pdf', 'extrato.pdf') as any;

    expect(result.transactions[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
```

- [ ] **Step 2: Rodar teste para confirmar que falha**

```powershell
cd C:\Users\mario\projetos\financas\core-finance-service
npx jest src/modules/invoices/invoice.service.test.ts --no-coverage
```

Esperado: FAIL — `InvoiceService` ainda importa `TransactionAIService`.

- [ ] **Step 3: Atualizar invoice.service.ts**

Substitua o conteúdo completo de `core-finance-service/src/modules/invoices/invoice.service.ts`:

```typescript
import { aiServiceClient } from '../../lib/ai-service.client';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { CategoryService } from '../categories/category.service';
import { InvoiceParserService } from './invoice.parser.service';

export interface ParsedTransaction {
  description: string;
  amount: number;
  date: string;
  type: string;
  categoryId: string | null;
  subCategoryId: string | null;
  category: string | null | undefined;
  subCategory: string | null | undefined;
  confidence: number;
  status: 'review';
  account: 'Importado';
}

export interface InvoiceParseResult {
  fileName: string;
  totalFound: number;
  transactions: ParsedTransaction[];
}

export type InvoiceParseOutcome =
  | InvoiceParseResult
  | { parseError: true; message: string }
  | { noTransactions: true };

export class InvoiceService {
  private readonly parserService = new InvoiceParserService();
  private readonly categoryService = new CategoryService();

  async checkAiConsent(userId: string): Promise<boolean> {
    const consent = await getInternalUserConsent(userId);
    return consent?.aiProcessing !== false;
  }

  async parseInvoice(
    userId: string,
    fileBuffer: Buffer,
    mimetype: string,
    filename: string,
  ): Promise<InvoiceParseOutcome> {
    let extractedTransactions;
    try {
      extractedTransactions = await this.parserService.parse(fileBuffer, mimetype, filename);
    } catch (error: any) {
      return { parseError: true, message: error?.message ?? 'Parse error' };
    }

    if (extractedTransactions.length === 0) {
      return { noTransactions: true };
    }

    const categoriesToUse = await this.categoryService.findAll(userId);

    const transactionsToCategorize = extractedTransactions.map((transaction) => ({
      description: transaction.rawDescription,
      amount: transaction.rawAmount,
      date: transaction.date,
      type: transaction.type,
    }));

    const categorizedResults = await aiServiceClient.categorize(userId, transactionsToCategorize, categoriesToUse);

    const transactions: ParsedTransaction[] = categorizedResults.map((result) => ({
      description: result.description,
      amount: result.amount / 100,
      date: result.date ?? new Date().toISOString().split('T')[0],
      type: result.type ?? 'expense',
      categoryId: result.categoryId ?? null,
      subCategoryId: result.subCategoryId ?? null,
      category: result.categoryName,
      subCategory: result.subCategoryName,
      confidence: result.confidence,
      status: 'review',
      account: 'Importado',
    }));

    return { fileName: filename, totalFound: transactions.length, transactions };
  }
}

export const invoiceService = new InvoiceService();
```

- [ ] **Step 4: Rodar teste para confirmar que passa**

```powershell
npx jest src/modules/invoices/invoice.service.test.ts --no-coverage
```

Esperado: 4 testes PASS.

- [ ] **Step 5: Rodar suite completa**

```powershell
npm test
```

Esperado: todos os testes anteriores + 4 novos = 15 testes passando.

- [ ] **Step 6: Commit**

```powershell
git add src/modules/invoices/invoice.service.ts src/modules/invoices/invoice.service.test.ts
git commit -m "feat(core): migrar invoice.service para aiServiceClient.categorize"
```

---

### Task 3: Remover transactions.ai.service.ts, transaction-cache.service.ts e models CompanyIntelligence/TransactionCache do schema

Com `invoice.service.ts` migrado, `transactions.ai.service.ts` não é mais chamado em runtime (apenas exporta tipos, já substituídos na Task 1). `transaction-cache.service.ts` fica órfão.

**Files:**
- Delete: `core-finance-service/src/modules/transactions/transactions.ai.service.ts`
- Delete: `core-finance-service/src/lib/transaction-cache.service.ts`
- Modify: `core-finance-service/prisma/schema.prisma`

- [ ] **Step 1: Verificar que nenhum arquivo importa os módulos a deletar**

```powershell
cd C:\Users\mario\projetos\financas\core-finance-service
Select-String -Path "src\**\*.ts" -Pattern "transactions\.ai\.service|transaction-cache\.service" -Recurse | Select-Object Filename, LineNumber, Line
```

Esperado: nenhuma linha — se aparecer algo diferente de `transactions.ai.service.ts` e `transaction-cache.service.ts` eles próprios, corrija antes de prosseguir.

- [ ] **Step 2: Deletar os arquivos**

```powershell
Remove-Item "src\modules\transactions\transactions.ai.service.ts"
Remove-Item "src\lib\transaction-cache.service.ts"
```

- [ ] **Step 3: Remover CompanyIntelligence e TransactionCache do schema do core-finance-service**

Abra `core-finance-service/prisma/schema.prisma`. Remova os dois models inteiros (linhas 149–178):

```prisma
model CompanyIntelligence {
  id             String   @id @default(uuid()) @db.Uuid
  rawDescription String   @unique @map("raw_description")
  companyName    String?  @map("company_name")
  cnpj           String?
  cnae           String?
  category       String
  subCategory    String?  @map("sub_category")
  confidence     Decimal  @db.Decimal(3, 2)
  createdAt      DateTime @default(now()) @map("created_at")
  updatedAt      DateTime @updatedAt @map("updated_at")

  @@index([rawDescription])
  @@map("company_intelligence")
}

model TransactionCache {
  id              Int      @id @default(autoincrement())
  transactionHash String   @unique @db.VarChar(64) @map("transaction_hash")
  description     String   @db.VarChar(255)
  category        String   @db.VarChar(100)
  subCategory     String?  @db.VarChar(100) @map("sub_category")
  confidence      Decimal  @db.Decimal(3, 2)
  createdAt       DateTime @default(now()) @map("created_at")
  lastUsedAt      DateTime @default(now()) @updatedAt @map("last_used_at")

  @@index([transactionHash])
  @@index([lastUsedAt])
  @@map("transaction_cache")
}
```

- [ ] **Step 4: Gerar a migração Prisma**

```powershell
npx prisma migrate dev --name remove_company_intelligence_transaction_cache
```

Esperado: criado `prisma/migrations/<timestamp>_remove_company_intelligence_transaction_cache/migration.sql` com `DROP TABLE company_intelligence` e `DROP TABLE transaction_cache`.

Se não houver banco disponível, use `--create-only` para gerar apenas o arquivo SQL sem aplicar:

```powershell
npx prisma migrate dev --name remove_company_intelligence_transaction_cache --create-only
```

- [ ] **Step 5: Regenerar cliente Prisma**

```powershell
npx prisma generate
```

- [ ] **Step 6: Verificar build e testes**

```powershell
npm run build
npm test
```

Esperado: build limpo, 15 testes passando.

- [ ] **Step 7: Commit**

```powershell
git add prisma/schema.prisma prisma/migrations/ src/modules/transactions/transactions.ai.service.ts src/lib/transaction-cache.service.ts
git commit -m "refactor(core): remover TransactionAIService, TransactionCache e CompanyIntelligence do core_db"
```

---

### Task 4: Adicionar modelo FinancialInsight ao ai-service

O `ai-service` passa a armazenar os insights financeiros gerados pelo analytics em uma nova tabela `financial_insights` no `ai_db`. Esse modelo usa os campos originais do `core-finance-service` (`title`, `description`, `savingsAmount`, `type`).

**Files:**
- Modify: `ai-service/prisma/schema.prisma`

- [ ] **Step 1: Adicionar o modelo ao schema do ai-service**

Abra `ai-service/prisma/schema.prisma`. Adicione ao final do arquivo:

```prisma
/// Insights financeiros personalizados gerados pelo analytics — armazenados no ai_db
model FinancialInsight {
  id            String   @id @default(uuid()) @db.Uuid
  userId        String   @db.Uuid @map("user_id")
  title         String   @db.VarChar(80)
  description   String   @db.VarChar(240)
  savingsAmount Decimal  @default(0) @map("savings_amount") @db.Decimal(12, 2)
  type          String   @db.VarChar(20)
  createdAt     DateTime @default(now()) @map("created_at")

  @@index([userId])
  @@map("financial_insights")
}
```

- [ ] **Step 2: Gerar migração**

```powershell
cd C:\Users\mario\projetos\financas\ai-service
npx prisma migrate dev --name add_financial_insight
```

Ou somente o arquivo (sem banco disponível):

```powershell
npx prisma migrate dev --name add_financial_insight --create-only
```

- [ ] **Step 3: Regenerar cliente Prisma**

```powershell
npx prisma generate
```

- [ ] **Step 4: Build**

```powershell
npm run build
```

Esperado: sem erros.

- [ ] **Step 5: Commit**

```powershell
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat(ai): adicionar modelo FinancialInsight ao ai_db"
```

---

### Task 5: Criar módulo financial-insights no ai-service

Novo módulo com schema Zod, service, controller e routes para gerar e listar insights financeiros no formato legado (`title`, `description`, `savingsAmount`, `type`).

**Files:**
- Create: `ai-service/src/modules/financial-insights/financial-insight.schema.ts`
- Create: `ai-service/src/modules/financial-insights/financial-insight.service.ts`
- Create: `ai-service/src/modules/financial-insights/financial-insight.service.test.ts`
- Create: `ai-service/src/modules/financial-insights/financial-insight.controller.ts`
- Create: `ai-service/src/modules/financial-insights/financial-insight.routes.ts`

- [ ] **Step 1: Criar financial-insight.schema.ts**

```typescript
// ai-service/src/modules/financial-insights/financial-insight.schema.ts
import { z } from 'zod';

export const generateFinancialInsightsRequestSchema = z.object({
  userId: z.string().uuid(),
  context: z.record(z.string(), z.unknown()),
});

export const financialInsightItemSchema = z.object({
  title: z.string().min(1).max(80),
  description: z.string().min(1).max(240),
  savingsAmount: z.number().min(0).default(0),
  type: z.enum(['saving', 'alert', 'tip']).default('tip'),
});

export const getFinancialInsightsQuerySchema = z.object({
  userId: z.string().uuid(),
});

export type GenerateFinancialInsightsRequest = z.infer<typeof generateFinancialInsightsRequestSchema>;
export type FinancialInsightItem = z.infer<typeof financialInsightItemSchema>;
```

- [ ] **Step 2: Criar o teste primeiro (TDD)**

Crie `ai-service/src/modules/financial-insights/financial-insight.service.test.ts`:

```typescript
jest.mock('../../lib/prisma', () => ({
  prisma: {
    financialInsight: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn(),
    },
  },
}));

jest.mock('../../lib/ai-adapter', () => ({
  aiAdapter: {
    generate: jest.fn(),
  },
}));

import { aiAdapter } from '../../lib/ai-adapter';
import { prisma } from '../../lib/prisma';
import { FinancialInsightsService } from './financial-insight.service';

const service = new FinancialInsightsService();

describe('FinancialInsightsService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('generate', () => {
    it('chama aiAdapter, persiste insights e retorna array formatado', async () => {
      const mockInsights = [
        { title: 'Reduza gastos em delivery', description: 'Você gastou R$800 em delivery este mês.', savingsAmount: 400, type: 'saving' },
        { title: 'Assinatura duplicada', description: 'Netflix aparece duas vezes na sua fatura.', savingsAmount: 55, type: 'alert' },
      ];

      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: JSON.stringify(mockInsights),
        provider: 'gemini',
        durationMs: 800,
      });

      const createdAt = new Date('2026-05-24T10:00:00Z');
      (prisma.financialInsight.findMany as jest.Mock).mockResolvedValue(
        mockInsights.map((ins, i) => ({
          id: `id-${i}`,
          userId: 'user-1',
          title: ins.title,
          description: ins.description,
          savingsAmount: ins.savingsAmount,
          type: ins.type,
          createdAt,
        })),
      );

      const result = await service.generate('user-1', { summary: {}, subscriptions: [], budgets_variance: [] });

      expect(aiAdapter.generate).toHaveBeenCalledTimes(1);
      expect(prisma.financialInsight.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
      expect(prisma.financialInsight.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.arrayContaining([
            expect.objectContaining({ userId: 'user-1', title: 'Reduza gastos em delivery' }),
          ]),
        }),
      );
      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({ title: 'Reduza gastos em delivery', savingsAmount: mockInsights[0].savingsAmount });
    });

    it('lança erro quando IA retorna JSON inválido', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: 'não é JSON',
        provider: 'gemini',
        durationMs: 200,
      });

      await expect(service.generate('user-1', {})).rejects.toThrow();
    });

    it('lança erro quando IA retorna array vazio', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: '[]',
        provider: 'gemini',
        durationMs: 200,
      });

      await expect(service.generate('user-1', {})).rejects.toThrow();
    });
  });

  describe('getRecent', () => {
    it('retorna insights recentes do usuário ordenados por data', async () => {
      const rows = [
        { id: 'id-1', userId: 'user-1', title: 'Tip A', description: 'Desc A', savingsAmount: 0, type: 'tip', createdAt: new Date() },
      ];
      (prisma.financialInsight.findMany as jest.Mock).mockResolvedValue(rows);

      const result = await service.getRecent('user-1');

      expect(prisma.financialInsight.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'user-1' } }),
      );
      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('Tip A');
    });
  });
});
```

- [ ] **Step 3: Rodar teste para confirmar que falha**

```powershell
cd C:\Users\mario\projetos\financas\ai-service
npx jest src/modules/financial-insights/financial-insight.service.test.ts --no-coverage
```

Esperado: FAIL — módulo não existe ainda.

- [ ] **Step 4: Criar financial-insight.service.ts**

```typescript
// ai-service/src/modules/financial-insights/financial-insight.service.ts
import { z } from 'zod';
import { aiAdapter } from '../../lib/ai-adapter';
import { prisma } from '../../lib/prisma';
import { financialInsightItemSchema } from './financial-insight.schema';

const aiInsightArraySchema = z.array(financialInsightItemSchema).min(1).max(4);

export class FinancialInsightsService {
  async generate(userId: string, context: Record<string, unknown>) {
    const prompt = `
      Atue como um Especialista em Financas Pessoais de alto nivel. Analise os seguintes dados do usuario:
      ${JSON.stringify(context, null, 2)}

      Com base nesses dados, gere de 2 a 4 insights financeiros curtos e impactantes para ajudar o usuario a melhorar sua vida financeira.
      O seu objetivo e ser didatico e pratico.

      Retorne APENAS um JSON no formato de lista abaixo, sem texto adicional:
      [{
        "title": "Titulo curto (maximo 40 caracteres)",
        "description": "Explicacao do insight e dica pratica (maximo 140 caracteres)",
        "savingsAmount": 0,
        "type": "saving"
      }]
    `;

    const { text: responseText, provider, durationMs } = await aiAdapter.generate(prompt, { format: 'json' });
    console.info(`[FinancialInsights] Gerado | provider=${provider} durationMs=${durationMs} userId=${userId}`);

    const jsonContent = responseText.replace(/```json|```/g, '').trim();
    const jsonStart = jsonContent.indexOf('[');
    const jsonEnd = jsonContent.lastIndexOf(']');

    if (jsonStart === -1 || jsonEnd === -1) {
      throw new Error('IA não retornou array JSON válido para insights financeiros');
    }

    const insights = aiInsightArraySchema.parse(JSON.parse(jsonContent.substring(jsonStart, jsonEnd + 1)));

    await prisma.financialInsight.deleteMany({ where: { userId } });

    await prisma.financialInsight.createMany({
      data: insights.map((insight) => ({
        userId,
        title: insight.title,
        description: insight.description,
        savingsAmount: insight.savingsAmount ?? 0,
        type: insight.type ?? 'tip',
      })),
    });

    return prisma.financialInsight.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getRecent(userId: string) {
    return prisma.financialInsight.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }
}

export const financialInsightsService = new FinancialInsightsService();
```

- [ ] **Step 5: Criar financial-insight.controller.ts**

```typescript
// ai-service/src/modules/financial-insights/financial-insight.controller.ts
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { GenerateFinancialInsightsRequest } from './financial-insight.schema';
import { financialInsightsService } from './financial-insight.service';

export async function generateFinancialInsightsHandler(
  request: FastifyRequest<{ Body: GenerateFinancialInsightsRequest }>,
  reply: FastifyReply,
) {
  const { userId, context } = request.body;
  const insights = await financialInsightsService.generate(userId, context);
  return reply.status(200).send({ insights });
}

export async function getFinancialInsightsHandler(
  request: FastifyRequest<{ Querystring: { userId: string } }>,
  reply: FastifyReply,
) {
  const { userId } = request.query;
  const insights = await financialInsightsService.getRecent(userId);
  return reply.status(200).send({ insights });
}
```

- [ ] **Step 6: Criar financial-insight.routes.ts**

```typescript
// ai-service/src/modules/financial-insights/financial-insight.routes.ts
import type { FastifyInstance } from 'fastify';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { generateFinancialInsightsHandler, getFinancialInsightsHandler } from './financial-insight.controller';

export async function financialInsightsRoutes(app: FastifyInstance) {
  app.post('/financial-insights', {
    preHandler: [verifyServiceToken],
    schema: {
      tags: ['Internal - Financial Insights'],
      summary: 'Gera insights financeiros personalizados com IA',
      security: [{ serviceToken: [] }],
    },
    handler: generateFinancialInsightsHandler,
  });

  app.get('/financial-insights', {
    preHandler: [verifyServiceToken],
    schema: {
      tags: ['Internal - Financial Insights'],
      summary: 'Lista insights financeiros recentes de um usuário',
      security: [{ serviceToken: [] }],
    },
    handler: getFinancialInsightsHandler,
  });
}
```

- [ ] **Step 7: Rodar teste para confirmar que passa**

```powershell
npx jest src/modules/financial-insights/financial-insight.service.test.ts --no-coverage
```

Esperado: 4 testes PASS.

- [ ] **Step 8: Suite completa do ai-service**

```powershell
npm test
```

Esperado: 23 + 4 = 27 testes passando (ou mais, dependendo de quantos testes existem atualmente).

- [ ] **Step 9: Commit**

```powershell
git add src/modules/financial-insights/ prisma/
git commit -m "feat(ai): adicionar módulo financial-insights com geração e listagem de insights"
```

---

### Task 6: Registrar rotas financial-insights no app.ts do ai-service

**Files:**
- Modify: `ai-service/src/app.ts`

- [ ] **Step 1: Importar e registrar as novas rotas**

Em `ai-service/src/app.ts`, adicione o import após a linha de `insightsRoutes`:

```typescript
import { financialInsightsRoutes } from './modules/financial-insights/financial-insight.routes';
```

Adicione o tag do Swagger no array `tags` (após `'Internal - Insights'`):

```typescript
{ name: 'Internal - Financial Insights', description: 'Endpoints internos de insights financeiros (service-to-service)' },
```

Registre as rotas após `app.register(insightsRoutes, { prefix: '/internal' })`:

```typescript
app.register(financialInsightsRoutes, { prefix: '/internal' });
```

- [ ] **Step 2: Build e testes**

```powershell
npm run build
npm test
```

Esperado: build limpo, todos os testes passando.

- [ ] **Step 3: Commit**

```powershell
git add src/app.ts
git commit -m "feat(ai): registrar rotas /internal/financial-insights no app"
```

---

### Task 7: Estender AiServiceClient com métodos de financial insights + testes

**Files:**
- Modify: `core-finance-service/src/lib/ai-service.client.ts`
- Modify: `core-finance-service/src/lib/ai-service.client.test.ts`

- [ ] **Step 1: Adicionar interface AiFinancialInsight ao ai-service.client.ts**

Em `core-finance-service/src/lib/ai-service.client.ts`, adicione a interface após `AiExtractedTransaction`:

```typescript
export interface AiFinancialInsight {
  id: string;
  userId: string;
  title: string;
  description: string;
  savingsAmount: number;
  type: string;
  createdAt: string;
}
```

- [ ] **Step 2: Adicionar os métodos na classe AiServiceClient**

Dentro da classe `AiServiceClient`, após o método `extractTransactions`, adicione:

```typescript
async generateFinancialInsights(
  userId: string,
  context: Record<string, unknown>,
): Promise<AiFinancialInsight[]> {
  try {
    const response = await fetch(new URL('/internal/financial-insights', this.baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-service-token': this.serviceToken },
      body: JSON.stringify({ userId, context }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new Error(`ai-service POST /financial-insights returned ${response.status}`);
    const data = (await response.json()) as { insights: AiFinancialInsight[] };
    return data.insights;
  } catch (err) {
    console.warn(
      '[AiServiceClient] generateFinancialInsights falhou — retornando array vazio:',
      err instanceof Error ? err.message : String(err),
    );
    return [];
  }
}

async getFinancialInsights(userId: string): Promise<AiFinancialInsight[]> {
  try {
    const url = new URL('/internal/financial-insights', this.baseUrl);
    url.searchParams.set('userId', userId);
    const response = await fetch(url, {
      headers: { 'x-service-token': this.serviceToken },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new Error(`ai-service GET /financial-insights returned ${response.status}`);
    const data = (await response.json()) as { insights: AiFinancialInsight[] };
    return data.insights;
  } catch (err) {
    console.warn(
      '[AiServiceClient] getFinancialInsights falhou — retornando array vazio:',
      err instanceof Error ? err.message : String(err),
    );
    return [];
  }
}
```

- [ ] **Step 3: Adicionar testes em ai-service.client.test.ts**

Abra `core-finance-service/src/lib/ai-service.client.test.ts`. Adicione ao final do `describe('AiServiceClient')` ou em um novo `describe`:

```typescript
describe('generateFinancialInsights', () => {
  it('retorna insights quando resposta é ok', async () => {
    const insights = [
      { id: 'id-1', userId: 'user-1', title: 'Tip A', description: 'Desc A', savingsAmount: 0, type: 'tip', createdAt: '2026-05-24T00:00:00.000Z' },
    ];
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ insights }),
    }) as any;

    const result = await client.generateFinancialInsights('user-1', { summary: {} });

    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Tip A');
    expect(global.fetch).toHaveBeenCalledWith(
      expect.objectContaining({ href: expect.stringContaining('/internal/financial-insights') }),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('retorna array vazio quando falha', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('timeout')) as any;
    const result = await client.generateFinancialInsights('user-1', {});
    expect(result).toEqual([]);
  });
});

describe('getFinancialInsights', () => {
  it('retorna insights recentes quando resposta é ok', async () => {
    const insights = [
      { id: 'id-2', userId: 'user-1', title: 'Alert B', description: 'Desc B', savingsAmount: 50, type: 'alert', createdAt: '2026-05-24T00:00:00.000Z' },
    ];
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ insights }),
    }) as any;

    const result = await client.getFinancialInsights('user-1');

    expect(result).toHaveLength(1);
    expect(result[0].type).toBe('alert');
    expect(global.fetch).toHaveBeenCalledWith(
      expect.objectContaining({ href: expect.stringContaining('userId=user-1') }),
      expect.not.objectContaining({ method: 'POST' }),
    );
  });

  it('retorna array vazio quando resposta não é ok', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 }) as any;
    const result = await client.getFinancialInsights('user-1');
    expect(result).toEqual([]);
  });
});
```

- [ ] **Step 4: Rodar apenas ai-service.client.test.ts**

```powershell
cd C:\Users\mario\projetos\financas\core-finance-service
npx jest src/lib/ai-service.client.test.ts --no-coverage
```

Esperado: 8 + 4 novos = 12 testes PASS (ou mais, conforme já existia).

- [ ] **Step 5: Suite completa**

```powershell
npm test
```

Esperado: todos os testes passando.

- [ ] **Step 6: Commit**

```powershell
git add src/lib/ai-service.client.ts src/lib/ai-service.client.test.ts
git commit -m "feat(core): adicionar generateFinancialInsights e getFinancialInsights no AiServiceClient"
```

---

### Task 8: Migrar analytics.service.ts para usar AiServiceClient

Remove `prisma.aiInsight` e `aiAdapter.generate` do módulo de analytics. O service passa a delegar geração e listagem de insights ao `aiServiceClient`.

**Files:**
- Create: `core-finance-service/src/modules/analytics/analytics.service.test.ts`
- Modify: `core-finance-service/src/modules/analytics/analytics.service.ts`

- [ ] **Step 1: Criar o teste (TDD)**

Crie `core-finance-service/src/modules/analytics/analytics.service.test.ts`:

```typescript
jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: {
      findMany: jest.fn(),
    },
  },
}));

jest.mock('../../lib/ai-service.client', () => ({
  aiServiceClient: {
    generateFinancialInsights: jest.fn(),
    getFinancialInsights: jest.fn(),
  },
}));

import { aiServiceClient } from '../../lib/ai-service.client';
import { prisma } from '../../lib/prisma';
import { AnalyticsService } from './analytics.service';

const service = new AnalyticsService();

describe('AnalyticsService.generateAIInsights', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('coleta contexto, chama aiServiceClient.generateFinancialInsights e retorna insights mapeados', async () => {
    const now = new Date();
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      { description: 'Mercado', amount: '200', type: 'expense', transactionDate: now, category: { name: 'Alimentação' } },
    ]);

    const insights = [
      { id: 'id-1', userId: 'user-1', title: 'Tip', description: 'Dica', savingsAmount: 100, type: 'saving', createdAt: now.toISOString() },
    ];
    (aiServiceClient.generateFinancialInsights as jest.Mock).mockResolvedValue(insights);

    // Mockar os métodos internos que buscam contexto
    jest.spyOn(service as any, 'getRule503020').mockResolvedValue({ essential: 0, lifestyle: 0, financial_goals: 0, income: 0 });
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([]);
    jest.spyOn(service as any, 'getBudgetVariance').mockResolvedValue([]);

    const result = await service.generateAIInsights('user-1');

    expect(aiServiceClient.generateFinancialInsights).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        summary: expect.any(Object),
        subscriptions: expect.any(Array),
        budgets_variance: expect.any(Array),
        recent_transactions: expect.any(Array),
      }),
    );
    expect(result[0]).toMatchObject({ title: 'Tip', savings_amount: 100, created_at: now.toISOString() });
  });

  it('retorna array vazio quando aiServiceClient retorna vazio (fail-open)', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (aiServiceClient.generateFinancialInsights as jest.Mock).mockResolvedValue([]);
    jest.spyOn(service as any, 'getRule503020').mockResolvedValue({});
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([]);
    jest.spyOn(service as any, 'getBudgetVariance').mockResolvedValue([]);

    const result = await service.generateAIInsights('user-1');

    expect(result).toEqual([]);
  });
});

describe('AnalyticsService.getAIInsights', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('delega para aiServiceClient.getFinancialInsights e mapeia resultado', async () => {
    const now = new Date().toISOString();
    const insights = [
      { id: 'id-1', userId: 'user-1', title: 'Alert', description: 'Alerta', savingsAmount: 50, type: 'alert', createdAt: now },
    ];
    (aiServiceClient.getFinancialInsights as jest.Mock).mockResolvedValue(insights);

    const result = await service.getAIInsights('user-1');

    expect(aiServiceClient.getFinancialInsights).toHaveBeenCalledWith('user-1');
    expect(result[0]).toMatchObject({ savingsAmount: 50, createdAt: now });
  });
});
```

- [ ] **Step 2: Rodar teste para confirmar que falha**

```powershell
cd C:\Users\mario\projetos\financas\core-finance-service
npx jest src/modules/analytics/analytics.service.test.ts --no-coverage
```

Esperado: FAIL — `analytics.service.ts` ainda usa `prisma.aiInsight` e `aiAdapter`.

- [ ] **Step 3: Modificar analytics.service.ts**

Faça as seguintes alterações em `core-finance-service/src/modules/analytics/analytics.service.ts`:

**a) Remover imports desnecessários.** Troque:

```typescript
import { aiAdapter } from '../../lib/ai-adapter';
import { Logged } from '../../lib/logger.decorator';
import type { ContextualLogger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
```

por:

```typescript
import { aiServiceClient } from '../../lib/ai-service.client';
import { Logged } from '../../lib/logger.decorator';
import type { ContextualLogger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
```

**b) Remover o schema local.** Delete as linhas:

```typescript
const aiInsightPayloadSchema = z.array(z.object({
  title: z.string().min(1).max(80),
  description: z.string().min(1).max(240),
  savingsAmount: z.number().min(0).default(0),
  type: z.enum(['saving', 'alert', 'tip']).default('tip'),
})).min(1).max(4);
```

**c) Substituir o corpo do método `generateAIInsights`.** O método atual (linhas 267–356) deve ser substituído por:

```typescript
async generateAIInsights(userId: string) {
  const month = new Date().getMonth() + 1;
  const year = new Date().getFullYear();

  const [rule503020, saas, variance, rawTransactions] = await Promise.all([
    this.getRule503020(userId, month, year),
    this.getSaaSHunter(userId),
    this.getBudgetVariance(userId, month, year),
    prisma.transaction.findMany({
      where: { userId },
      select: {
        description: true,
        amount: true,
        type: true,
        transactionDate: true,
        category: { select: { name: true } },
      },
      orderBy: { transactionDate: 'desc' },
      take: 70,
    }),
  ]);

  const transactions = rawTransactions.map((transaction) => ({
    description: this.sanitizePromptText(transaction.description),
    amount: Number(transaction.amount),
    type: transaction.type,
    category: transaction.category?.name ?? 'Outros',
    transactionDate: transaction.transactionDate,
  }));

  const context = {
    summary: rule503020,
    subscriptions: saas,
    budgets_variance: variance,
    recent_transactions: transactions,
  };

  const insights = await aiServiceClient.generateFinancialInsights(userId, context);

  return insights.map((insight) => ({
    ...insight,
    savings_amount: insight.savingsAmount,
    created_at: insight.createdAt,
  }));
}
```

**d) Substituir o corpo do método `getAIInsights`:**

```typescript
async getAIInsights(userId: string) {
  const insights = await aiServiceClient.getFinancialInsights(userId);
  return insights.map((insight) => ({
    ...insight,
    savingsAmount: insight.savingsAmount,
    createdAt: insight.createdAt,
  }));
}
```

**e) Remover import de `z` se não for mais usado no arquivo** (verificar se é usado em outro lugar antes de remover).

- [ ] **Step 4: Rodar teste para confirmar que passa**

```powershell
npx jest src/modules/analytics/analytics.service.test.ts --no-coverage
```

Esperado: 4 testes PASS.

- [ ] **Step 5: Suite completa**

```powershell
npm test
```

Esperado: todos os testes passando.

- [ ] **Step 6: Commit**

```powershell
git add src/modules/analytics/analytics.service.ts src/modules/analytics/analytics.service.test.ts
git commit -m "feat(core): migrar analytics.service para aiServiceClient (insights no ai_db)"
```

---

### Task 9: Remover AiInsight do schema do core-finance-service

**Files:**
- Modify: `core-finance-service/prisma/schema.prisma`

- [ ] **Step 1: Verificar que nenhum código usa prisma.aiInsight**

```powershell
cd C:\Users\mario\projetos\financas\core-finance-service
Select-String -Path "src\**\*.ts" -Pattern "aiInsight|ai_insights" -Recurse | Select-Object Filename, LineNumber, Line
```

Esperado: nenhuma ocorrência. Se aparecer algo, corrija antes de continuar.

- [ ] **Step 2: Remover o model AiInsight do schema**

Em `core-finance-service/prisma/schema.prisma`, remova o bloco completo:

```prisma
model AiInsight {
  id            String   @id @default(uuid()) @db.Uuid
  userId        String   @db.Uuid @map("user_id")
  title         String
  description   String
  savingsAmount Decimal? @default(0) @map("savings_amount") @db.Decimal(12, 2)
  type          String
  createdAt     DateTime @default(now()) @map("created_at")

  @@index([userId])
  @@map("ai_insights")
}
```

- [ ] **Step 3: Gerar migração**

```powershell
npx prisma migrate dev --name remove_ai_insight
```

Ou apenas criar o arquivo (sem banco disponível):

```powershell
npx prisma migrate dev --name remove_ai_insight --create-only
```

- [ ] **Step 4: Regenerar cliente Prisma**

```powershell
npx prisma generate
```

- [ ] **Step 5: Build e testes finais**

```powershell
npm run build
npm test
```

Esperado: build limpo, todos os testes passando.

- [ ] **Step 6: Commit**

```powershell
git add prisma/schema.prisma prisma/migrations/
git commit -m "refactor(core): remover AiInsight do core_db — persistência migrada para ai_db"
```

---

### Task 10: Atualizar MIGRATION.md

**Files:**
- Modify: `backend/MIGRATION.md`

- [ ] **Step 1: Marcar o item como concluído**

Em `C:\Users\mario\projetos\financas\backend\MIGRATION.md`, troque:

```markdown
- [ ] Separar persistências de IA hoje temporariamente mantidas no `core-finance-service` (`AiInsight`, `CompanyIntelligence`, `TransactionCache`) — migrar para `ai_db`
```

por:

```markdown
- [x] Separar persistências de IA hoje temporariamente mantidas no `core-finance-service` (`AiInsight`, `CompanyIntelligence`, `TransactionCache`) — migrar para `ai_db`
```

- [ ] **Step 2: Atualizar nota de status da Fase 3**

Adicione ao final das notas da Fase 3:

```markdown
> Status técnico (24/05/2026): `AiInsight`, `CompanyIntelligence` e `TransactionCache` removidos do `core_db`; toda persistência de IA centralizada no `ai_db` via `ai-service`.
```

- [ ] **Step 3: Commit**

```powershell
cd C:\Users\mario\projetos\financas
git add backend/MIGRATION.md
git commit -m "docs: marcar separação de persistências de IA como concluída"
```

---

## Verificação Final

Após todas as tasks:

```powershell
# ai-service
cd C:\Users\mario\projetos\financas\ai-service
npm run build
npm test
# Esperado: 27+ testes passando

# core-finance-service
cd C:\Users\mario\projetos\financas\core-finance-service
npm run build
npm test
# Esperado: 15+ testes passando, sem referências a prisma.aiInsight, prisma.companyIntelligence, prisma.transactionCache
```

Verificar que não existem mais referências às tabelas de IA no core-finance-service:

```powershell
cd C:\Users\mario\projetos\financas\core-finance-service
Select-String -Path "src\**\*.ts" -Pattern "aiInsight|companyIntelligence|transactionCache|TransactionAIService|transaction-cache" -Recurse
```

Esperado: nenhuma ocorrência.
