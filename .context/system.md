# system.md — Regras e Padrões de Código (FinWise Hub Backend)

> Documento gerado automaticamente via análise do código-fonte. Atualizar conforme o projeto evoluir.

---

## 1. Stack Tecnológica

| Camada | Tecnologia |
|--------|-----------|
| Runtime | Node.js (CommonJS) |
| Linguagem | TypeScript 6 — `strict: true`, target ES2022 |
| Framework HTTP | Fastify 5 |
| Segurança | `@fastify/helmet` (Headers HTTP) |
| Observabilidade | `fastify-metrics` (Prometheus) |
| Documentação | `@fastify/swagger` + `@fastify/swagger-ui` (OpenAPI 3) |
| Rate Limit | `@fastify/rate-limit` |
| Banco de Dados | PostgreSQL (via Prisma ORM) |
| Validação | Zod 3 + `fastify-type-provider-zod` |
| Datas | date-fns 4 |
| IA | Google Gemini (`@google/generative-ai`) + Ollama (fallback) |
| Parse de arquivos | pdf-parse (PDF), parser regex próprio (CSV) |
| Criptografia | Node.js `crypto` — AES-256-GCM |
| Cobertura de Testes| Jest (>85% line coverage) |
| Build | `tsc` → `./build` |

---

## 2. Estrutura de Módulos

Cada domínio de negócio vive em `src/modules/<nome>/` e **deve** conter:

```
<modulo>/
  <modulo>.routes.ts      # Registro de rotas Fastify + hooks
  <modulo>.controller.ts  # Handlers HTTP (static methods)
  <modulo>.service.ts     # Lógica de negócio complexa (quando necessário)
```

- Controllers exportam **apenas métodos estáticos** (`static async list`, `static async create`, etc.).
- Services são classes instanciáveis, decoradas com `@Logged('NomeDoModulo')`.
- Arquivos de rota **não contêm lógica de negócio** — apenas constroem o plugin Fastify.

---

## 3. Convenções de Nomenclatura

- Arquivos: `kebab-case` com sufixo descritivo (`auth.controller.ts`, `invoice.parser.service.ts`).
- Classes: `PascalCase` (`TransactionController`, `InvoiceParserService`).
- Funções e variáveis: `camelCase`.
- Tabelas: `snake_case` (ex: `transaction_date`, `user_id`, `monthly_payment`).
- Variáveis de ambiente: `UPPER_SNAKE_CASE`.

---

## 4. Autenticação e Autorização

- **Toda rota protegida** usa o hook `verifyJWT` via `app.addHook('onRequest', verifyJWT)` no arquivo de rotas.
- Os tokens JWT são assinados e validados pelo backend usando `JWT_SECRET`.
- Após validação, `request.user` é tipado como `{ sub: string }` onde `sub` = UUID do usuário no banco.

---

## 5. Padrão de Acesso ao Banco (Prisma)

- Todas as queries usam o singleton `prisma` importado de `src/lib/prisma.ts`.
- Responses paginadas seguem o padrão: `{ data: T[], meta: { page, limit, total } }`.
- Valores monetários são armazenados como **float/decimal** (em reais) no banco. A conversão para centavos (`* 100`) acontece apenas nas respostas da API.

---

## 6. Logging

- **Não use `console.log/error/warn`** — use o logger do Fastify ou o logger contextualizado via decorator.
- Serviços decorados com `@Logged('NomeModulo')` recebem `this.logger: ContextualLogger` automaticamente.
- Nos controllers, use `request.log` (logger com contexto da requisição).
- Níveis de uso:
  - `debug`: Detalhes internos, contagens, estados intermediários.
  - `info`: Início/fim de operações relevantes, autenticações bem-sucedidas.
  - `warn`: Falhas esperadas (token inválido, usuário não encontrado, fallback de IA).
  - `error`: Erros inesperados e exceções.
- Sempre inclua um **objeto de contexto** como primeiro argumento: `logger.info({ userId, count }, 'mensagem')`.

---

## 7. Tratamento de Erros

- Controllers devem fazer `throw error` diretamente para deixar o `errorHandler` global tratar.
- O `errorHandler` em `app.ts` trata:
  - Erros de validação (Zod): status 400.
  - Erros de plugins (ex: Rate Limit): respeita o `err.statusCode`.
  - Erros genéricos: status 500.
- Use `try/catch` explícito apenas quando houver lógica de fallback específica (ex: fallback de IA no `AIAdapter`).
- Respostas de erro seguem: `{ message: string }` ou `{ message: string, error: string }`.
- Erros de negócio devem ser instanciados a partir de classes de erro customizadas (ex: `AppError`) que definem o status code apropriado.

---

## 8. Validação de Dados

- Toda entrada de rota é validada via **Zod** usando o `ZodTypeProvider`.
- Schemas são registrados no objeto `schema` da rota (`body`, `querystring`, `params`).
- O Fastify realiza a coerção e validação automática antes do controller ser executado.
- Variáveis de ambiente são validadas via Zod em `src/config/env.ts` — a aplicação falha no boot se inválidas.
- Schemas Zod devem utilizar o método `.describe()` para alimentar a documentação Swagger automaticamente.

---

## 9. Testes Unitários

- Unit tests usam **Jest** para validar controladores e serviços isoladamente.
- Mocks compartilhados são mantidos em `src/test/mocks/` para:
  - Prisma client (`prisma.mock.ts` via `jest-mock-extended`)
  - Fastify request/reply (`fastify.mock.ts`)
  - AI Adapter (`ai-adapter.mock.ts`)
- Controladores são testados injetando serviços falsos e substituindo chamadas externas de banco ou IA por mocks.
- Os testes de controladores focam em:
  - resgate de dados e transformação de resposta
  - tratamento de erros e fluxo de validação
  - integração do serviço com o cliente Prisma mockado

---

## 10. IA (AI Adapter)

- A classe `AIAdapter` implementa um padrão de **fallback em cadeia**: tenta Gemini primeiro, depois Ollama.
- **Nunca** chame `geminiModel` ou `ollamaClient` diretamente nos módulos — sempre use `aiAdapter.generate(prompt, options)` ou `getAIAdapter()`.
- Para respostas em JSON, passe `{ format: 'json' }` e trate o strip de markdown (` ```json `) antes do `JSON.parse`.
- O adapter é um singleton lazy inicializado por `getAIAdapter()`.

---

## 10. Configuração de Ambiente

Arquivo de referência: `.env.example`. Variáveis obrigatórias:

| Variável | Descrição |
|----------|-----------|
| `DATABASE_URL` | Connection string PostgreSQL |
| `JWT_SECRET` | Segredo para assinatura dos tokens JWT |
| `ENCRYPTION_KEY` | Chave AES-256 (exatamente 32 caracteres) |
| `GEMINI_API_KEY` | Chave da API Google Gemini |
| `OLLAMA_HOST` | URL do servidor Ollama (default: `http://localhost:11434`) |
| `OLLAMA_MODEL` | Modelo Ollama a usar (default: `llama3`) |
| `PORT` | Porta HTTP (default: `3333`) |
| `NODE_ENV` | `development` \| `test` \| `production` |

---

## 11. Scripts npm

```bash
npm run dev    # Inicia com tsx watch (hot reload)
npm run build  # Compila TypeScript → ./build
npm run test   # Executa suite Jest (Unit + Integration)
npm start      # Executa o build compilado
```

---

## 12. Rate Limiting

- Implementado via `@fastify/rate-limit` (não global).
- Ativado via configuração na rota: `config: { rateLimit: { max: X, timeWindow: 'Y' } }`.
- Estratégia focada em rotas sensíveis:
    - `/auth/login` e `/auth/register` (Brute-force).
    - `/analytics/ai-insights/generate` (IA / Custo).
    - `/transactions/upload` (IA / Processamento).

---

## 13. Observabilidade e Métricas

- Implementado via `fastify-metrics`.
- Endpoint `/metrics` expõe métricas padrão do Node.js e estatísticas de rotas para o Prometheus.
- Logs estruturados via Pino com `correlationId` propagado pelo `logContextPlugin`.

## 14. Documentação de API (Swagger)

- Gerada automaticamente a partir dos schemas Zod em `/docs`.
- Utiliza `@fastify/swagger` + `fastify-type-provider-zod`.
- Requisito: Todo endpoint deve conter `tags`, `summary` e `security` para uma documentação limpa.
- Suporta autenticação direta na interface via `bearerAuth`.
