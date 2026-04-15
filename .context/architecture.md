# architecture.md — Arquitetura do Backend (FinWise Hub)

> Documento gerado automaticamente via análise do código-fonte.

---

## Visão Geral

Backend REST API construído com **Fastify** + **TypeScript**, com arquitetura modular orientada a domínios. O banco de dados é gerenciado pelo **Supabase** (PostgreSQL), e a autenticação é delegada ao **Supabase Auth**. Capacidades de IA são fornecidas pelo **Google Gemini** com fallback para **Ollama** (local).

```
Cliente (React Frontend)
        │
        │ HTTP REST (Bearer JWT)
        ▼
┌───────────────────────────────────────────────────────┐
│                    Fastify Server                       │
│  ┌─────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │ CORS Plugin │  │ JWT Plugin   │  │ Multipart    │  │
│  └─────────────┘  └──────────────┘  │ Plugin       │  │
│                                     └──────────────┘  │
│  ┌──────────────────────────────────────────────────┐  │
│  │            Middlewares (onRequest hooks)          │  │
│  │  requestLoggerPlugin  │  logContextPlugin         │  │
│  │  verifyJWT (por rota protegida)                  │  │
│  └──────────────────────────────────────────────────┘  │
│                                                         │
│  ┌──────────────────────────────────────────────────┐  │
│  │                    Módulos (Rotas)                │  │
│  │  /auth  /transactions  /invoices  /analytics     │  │
│  │  /investments  /financings                       │  │
│  └──────────────────────────────────────────────────┘  │
│                                                         │
│  ┌──────────────────────────────────────────────────┐  │
│  │                  Shared Libs (src/lib)            │  │
│  │  supabase.ts  │  ai-adapter.ts  │  crypto.ts     │  │
│  │  logger.ts    │  file-parser.ts                  │  │
│  └──────────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────┘
        │                          │
        ▼                          ▼
  Supabase (Postgres)      AI Providers
  + Auth + RLS             (Gemini / Ollama)
```

---

## Bootstrap e Ciclo de Vida

```
server.ts
  └── bootstrap()
        └── app.listen(PORT)
              └── app.ts (Fastify instance)
                    ├── Plugins: cors, multipart, jwt
                    ├── Middlewares: requestLogger, logContext
                    ├── Health: GET /health
                    └── Módulos: authRoutes, transactionRoutes, ...
```

1. `server.ts` chama `bootstrap()` e faz o listen.
2. `app.ts` constrói e exporta a instância Fastify com todos os plugins e rotas registrados.
3. O logger global (`setLogger`) é inicializado logo após a criação do `app`, permitindo que libs como `supabase.ts` o usem de forma lazy.

---

## Módulos de Domínio

### `/auth` — Autenticação
```
auth.routes.ts
  POST /auth/register  → AuthController.register
  POST /auth/login     → AuthController.login
```
- Registra usuário na tabela `users` (Supabase) com senha hasheada (argon2).
- Login valida a senha e retorna um JWT assinado pelo Fastify.
- **Nota**: Há uma dupla camada de auth — o JWT customizado do Fastify (legacy) e o Supabase Auth (usado em `verifyJWT`). Os tokens são do Supabase Auth.

### `/transactions` — Transações Financeiras
```
transaction.routes.ts
  GET    /transactions        → TransactionController.list
  POST   /transactions/upload → TransactionController.upload
  GET    /transactions/stats  → TransactionController.stats
```
- `list`: Paginação com filtros por `category_id` e `status`.
- `upload`: Pipeline híbrido de extração:
  1. Tenta `InvoiceParserService` (regex determinístico, mais rápido).
  2. Se falhar ou retornar vazio, usa `TransactionAIService` (IA, mais lento).
  3. Categoriza em lote via IA (`categorizeTransactionsBatch`).
  4. Persiste no banco via Supabase.
- `stats`: Calcula income/expenses do mês atual com burn rate projetado.

### `/invoices` — Importação de Faturas
```
invoice.routes.ts
  POST /invoices/parse → InvoiceController.parse
```
- Recebe arquivo (PDF ou CSV), extrai transações via `InvoiceParserService`.
- Retorna as transações extraídas para revisão do usuário (sem persistir).

### `/analytics` — BI e Análise Financeira
```
analytics.routes.ts
  GET  /analytics/financial-rule     → regra 50-30-20
  GET  /analytics/subscriptions      → SaaS Hunter (recorrências)
  GET  /analytics/budget-variance    → orçado vs. realizado
  GET  /analytics/ai-insights        → lê insights da tabela ai_insights
  POST /analytics/ai-insights/generate → gera e persiste novos insights via IA
```
- `AnalyticsService.getRule503020`: Classifica gastos como Essenciais, Estilo de Vida ou Financeiros usando mapeamento estático de categorias.
- `AnalyticsService.getSaaSHunter`: Detecta padrões recorrentes (~30 dias) nos últimos 90 dias.
- `AnalyticsService.getBudgetVariance`: Cruza tabela `budgets` com gastos reais do mês.
- `AnalyticsService.generateAIInsights`: Agrega dados das 3 análises acima, envia para o AI Adapter, parseia JSON, persiste em `ai_insights`.

### `/investments` — Investimentos
```
investment.routes.ts
  GET    /investments          → list (paginado, filtros type/status)
  GET    /investments/summary  → totais, rentabilidade, breakdown por tipo
  GET    /investments/:id      → getById
  POST   /investments          → create
  PUT    /investments/:id      → update
  DELETE /investments/:id      → delete
```
- Tabela: `investments`.
- Campos principais: `name`, `type`, `institution`, `amount`, `current_value`, `rate`, `rate_type`, `start_date`, `end_date`, `status`.

### Testes Unitários (Arquitetura de Testes)
- A camada de testes unitários usa **Jest** com mocks isolados para serviços e clientes externos.
- Arquivos de mock compartilhados foram adicionados em `src/test/mocks/` para:
  - Supabase (`supabase.mock.ts`)
  - Fastify request/reply (`fastify.mock.ts`)
  - AI Adapter (`ai-adapter.mock.ts`)
- Os controladores são testados isoladamente, injetando serviços e substituindo chamadas de banco/IA por mocks.
- A solução atual documenta a abordagem de manter mocks reutilizáveis e consistentes com a cadeia de chamadas do Supabase.

### `/financings` — Financiamentos e Dívidas
```
financing.routes.ts
  GET    /financings                  → list (paginado, filtros type/status)
  GET    /financings/summary          → totais de dívida, parcelas, breakdown
  GET    /financings/:id              → getById
  POST   /financings                  → create
  PUT    /financings/:id              → update
  DELETE /financings/:id              → delete
  POST   /financings/:id/pay          → payInstallment
```
- Tabela: `financings`.
- Campos principais: `name`, `type`, `institution`, `total_amount`, `outstanding_amount`, `monthly_payment`, `interest_rate`, `installments_total`, `installments_paid`, `status`.
- `payInstallment`: Incrementa `installments_paid`, decrementa `outstanding_amount`, e muda `status` para `paid_off` quando todas as parcelas forem pagas.

---

## Camada de Dados (src/lib)

### `supabase.ts`
Exporta dois clientes:

| Cliente | Uso | RLS |
|---------|-----|-----|
| `supabase` | Admin (service role) | Bypassado |
| `getUserSupabase(token)` | Scoped ao usuário | Respeitado |

### `ai-adapter.ts`
Chain-of-responsibility com fallback automático:
```
AIAdapter.generate(prompt)
  ├── GeminiProvider.generate() → sucesso → retorna { text, provider: 'gemini' }
  └── [falha] → OllamaProvider.generate() → retorna { text, provider: 'ollama' }
                 └── [falha] → throw Error('All AI providers failed')
```

### `crypto.ts`
- Algoritmo: AES-256-GCM
- Formato do buffer: `[IV (12 bytes)][AuthTag (16 bytes)][Encrypted Data]`
- Função de encrypt: `encryptSymmetric(text) → Buffer`
- Função de decrypt: `decryptSymmetric(buffer) → string`

### `logger-instance.ts` + `logger.decorator.ts`
- `createServiceLogger(name)`: Cria um logger contextualizado.
- `@Logged('ModuleName')`: Decorator de classe que injeta `this.logger` automaticamente.

### `file-parser.ts`
- `FileParser.extractTextFromBuffer(buffer, filename)`: Extração de texto genérica (PDF → pdf-parse, outros → UTF-8).

---

## Tabelas Supabase (identificadas pelo código)

| Tabela | Módulo | Campos-chave |
|--------|--------|-------------|
| `users` | auth | `id`, `email`, `password_hash`, `currency` |
| `categories` | transactions | `id`, `name`, `parent_id`, `user_id` |
| `transactions` | transactions | `id`, `user_id`, `amount`, `type`, `transaction_date`, `description`, `status`, `category`, `sub_category` |
| `budgets` | analytics | `user_id`, `category`, `monthly_limit` |
| `ai_insights` | analytics | `user_id`, `title`, `description`, `savings_amount`, `type`, `created_at` |
| `investments` | investments | `id`, `user_id`, `name`, `type`, `institution`, `amount`, `current_value`, `rate`, `rate_type`, `start_date`, `end_date`, `status` |
| `financings` | financings | `id`, `user_id`, `name`, `type`, `institution`, `total_amount`, `outstanding_amount`, `monthly_payment`, `interest_rate`, `installments_total`, `installments_paid`, `start_date`, `end_date`, `status` |

---

## Fluxo de Autenticação (Request HTTP)

```
1. Cliente envia: Authorization: Bearer <supabase_jwt>
2. verifyJWT hook:
   a. Extrai token do header
   b. Chama supabase.auth.getUser(token)
   c. Se válido: request.user = { sub: user.id, token }
3. Controller:
   a. Extrai { sub: userId, token } de request.user
   b. Cria client = getUserSupabase(token)
   c. Todas as queries usam .eq('user_id', userId) + client com RLS
```

---

## Convenções de Resposta da API

```ts
// Lista paginada
{ data: T[], meta: { page: number, limit: number, total: number } }

// Recurso único
T (objeto direto)

// Criação
status 201 + T

// Deleção
status 204 (sem body)

// Erro de validação
status 400 + { message: string, errors: any[] }

// Não autenticado
status 401 + { message: string }

// Conflito
status 409 + { message: string }

// Erro interno
status 500 + { message: 'Internal Server Error' }
```
