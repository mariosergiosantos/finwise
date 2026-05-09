# architecture.md — Arquitetura do Backend (FinWise Hub)

> Última atualização: 2026-05-01. Revisar manualmente conforme o projeto avançar.

---

## Visão Geral

Backend REST API construído com **Fastify** + **TypeScript**, com arquitetura modular orientada a domínios. O banco de dados é gerenciado por **PostgreSQL** acessado via **Prisma ORM**, e a autenticação é feita de forma nativa com **JWT**. Capacidades de IA são fornecidas pelo **Google Gemini** com fallback para **Ollama** (local).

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
│  ┌─────────────┐  ┌──────────────┐                  │
│  │ Swagger     │  │ Rate Limit   │                  │
│  │ Plugin      │  │ Plugin       │                  │
│  └─────────────┘  └──────────────┘                  │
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
│  │  prisma.ts    │  ai-adapter.ts  │  crypto.ts     │  │
│  │  logger.ts    │  file-parser.ts                  │  │
│  └──────────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────┘
        │                          │
        ▼                          ▼
  PostgreSQL (Prisma)      AI Providers
                           (Gemini / Ollama)
```

---

## Bootstrap e Ciclo de Vida

```
server.ts
  └── bootstrap()
        └── app.listen(PORT)
              └── app.ts (Fastify instance)
                    ├── Plugins: cors, multipart, jwt, swagger, rate-limit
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
    - Esses schemas também alimentam automaticamente a documentação OpenAPI/Swagger.
2.  **Defesa em Profundidade (Controller Level)**:
    - Os controladores realizam uma chamada explícita a `schema.parse(request.body/query/params)`.
    - Isso garante que os controladores sejam tipados corretamente via `z.infer<T>` e funcionem com segurança mesmo se chamados fora do lifecycle do Fastify (ex: em testes unitários).

---

## Estratégia de Testes

O projeto adota uma pirâmide de testes focada em qualidade contínua e automação.

### 1. Testes Unitários
- **Objetivo**: Validar a lógica de negócio isolada nos controladores e serviços.
- **Framework**: Jest.
- **Isolamento**: Todo o acesso a banco de dados (Prisma) e IA é mockado via `jest.mock`.
- **Localização**: `src/modules/**/*.test.ts`.

### 2. Testes de Integração (Automatizados)
- **Objetivo**: Validar o ciclo bi-direcional da API (Request -> Plugins -> Zod -> Controller -> Response).
- **Framework**: Jest + `app.inject()`.
- **Isolamento**: Utiliza o núcleo real do Fastify mas mocka a camada de dados no perímetro (`prisma.ts`).
- **Localização**: `src/test/integration/*.test.ts`.

### 3. Automação (CI/CD)
- **GitHub Actions**: Configurado em `.github/workflows/test.yml`.
- **Objetivo**: Garantir cobertura mínima global de **85%** e zero regressões.
- Rodas as suites: `npm run build` -> `npm test`.

---

## Camada de Dados (src/lib)

### `prisma.ts`
Exporta a instância do `PrismaClient` para ser utilizada pelos controladores na comunicação com o PostgreSQL.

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
status 400 + { message: 'Validation Error', errors: [...] }
```
