# architecture.md — Arquitetura do Backend (FinWise Hub)

> Última atualização: 2026-04-15. Revisar manualmente conforme o projeto avançar.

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
│  │           Validação e Tipagem (Zod)              │  │
│  │  fastify-type-provider-zod (Lifecycle Validation)│  │
│  │  src/lib/schemas.ts (Shared Registry)            │  │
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
                    ├── Validation: validatorCompiler, serializerCompiler (Zod)
                    ├── Middlewares: requestLogger, logContext
                    ├── Health: GET /health
                    └── Módulos: authRoutes, transactionRoutes, ...
```

1. `server.ts` chama `bootstrap()` e faz o listen.
2. `app.ts` constrói a instância Fastify, configura o **Zod Type Provider** para validação automática e registra plugins/rotas.
3. O logger global (`setLogger`) é inicializado logo após a criação do `app`.

---

## Estratégia de Validação e Tipagem

O projeto utiliza **Zod** para garantir integridade de dados e segurança (Defense in Depth).

1.  **Validação de Perímetro (Route Level)**:
    - Todas as rotas são definidas usando o `ZodTypeProvider`.
    - Schemas Zod são anexados à configuração da rota (`body`, `querystring`, `params`).
    - O Fastify valida automaticamente o input antes de chegar ao controller, retornando `400 Bad Request` em caso de erro.
2.  **Defesa em Profundidade (Controller Level)**:
    - Os controladores realizam uma chamada explícita a `schema.parse(request.body/query/params)`.
    - Isso garante que os controladores sejam tipados corretamente via `z.infer<T>` e funcionem com segurança mesmo se chamados fora do lifecycle do Fastify (ex: em testes unitários).
3.  **Registro de Schemas Comuns (`src/lib/schemas.ts`)**:
    - Padronização de UUIDs, paginação e filtros temporais (Month/Year) para manter a API consistente.

---

## Módulos de Domínio

### `/auth` — Autenticação
- `POST /auth/register` e `POST /auth/login`.
- Validação estrita de e-mail e força de senha via Zod.
- Tokens JWT são emitidos pelo Supabase Auth.

### `/transactions` — Transações Financeiras
- Pipeline híbrido de extração (Regex + IA).
- Filtros de listagem padronizados por UUID e enumerações controladas.

### `/analytics` — BI e Análise Financeira
- `getRule503020`, `getSaaSHunter`, `getBudgetVariance`, `ai-insights`.
- Validação de parâmetros de query (month/year) garantindo que as consultas ao banco recebam apenas dados sanitizados.

### `/investments` e `/financings` — Ativos e Passivos
- Operações de CRUD completas com validação de campos obrigatórios e tipos monetários.
- No `update`, utiliza-se `.partial()` para permitir atualizações parciais mantendo a integridade dos tipos.

---

## Camada de Testes (Unitários)

- **Framework**: Jest.
- **Isolamento**: Mocks centralizados em `src/test/mocks/`.
- **Estratégia**: Mocking do cliente Supabase e AI Adapter para validar a lógica de negócio dos controladores e serviços.
- **Zod em Testes**: Como os controladores usam `.parse()`, os testes falham imediatamente ao passar dados inválidos nos mocks, servindo como documentação viva da API.

---

## Camada de Dados (src/lib)

### `supabase.ts`
Exporta `supabase` (admin) e `getUserSupabase(token)` (scoped/RLS).

### `ai-adapter.ts`
Chain-of-responsibility com fallback automático: Gemini → Ollama.

### `crypto.ts`
Criptografia simétrica AES-256-GCM para dados sensíveis.

---

## Convenções de Resposta da API

```ts
// Lista paginada
{ data: T[], meta: { page: number, limit: number, total: number } }

// Recurso único
T (objeto direto)

// Erro de validação (Zod)
status 400 + { 
  statusCode: 400, 
  error: 'Bad Request', 
  message: '...', 
  details: ZodErrorIssue[] 
}
```
