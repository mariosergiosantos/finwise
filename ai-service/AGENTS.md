# AGENTS.md

Orientações para agentes de IA ao trabalhar neste microservico de IA.

Mantenha este arquivo pequeno. Procedimentos, agents e hooks ficam no `.claude/` da raiz do monorepo (veja "Agentes e skills" abaixo).

## Visao Geral do Projeto

Microservico de IA do FinWise Hub. API REST Fastify 5 com TypeScript, PostgreSQL via Prisma, validacao Zod, testes Jest, Redis para cache e processamento assincrono via Redis Streams. Fornece categorizacao de transacoes e insights financeiros via Gemini, OpenRouter ou API da Anthropic (ordem em `AI_PROVIDERS`, modelo em `*_MODEL`), com fallback local para LM Studio (API compativel com OpenAI; modelos como Qwen3 ou Gemma 4).

Caminhos principais:

- `src/app.ts` - App Fastify, plugins, handler global de erros, registro de rotas.
- `src/server.ts` - Bootstrap HTTP com inicializacao de workers.
- `src/modules/categorization/` - Categorizacao de transacoes em lote: cache do usuario -> IA em blocos -> "Outros".
- `src/modules/insights/` - Geracao de insights financeiros via IA.
- `src/modules/financial-insights/` - Insights financeiros personalizados (publico + interno).
- `src/modules/chat/` - Chat com os dados (`/ai-chat`): loop de tool calling (`chat.service.ts`), catalogo e executor de ferramentas (`tools/`), cota e trava (`chat-limits.ts`), historico (`chat.repository.ts`) e retencao (`chat-cleanup.ts`). Ver `docs/ai-chat.md` na raiz.
- `src/workers/categorization.worker.ts` - Consome requests de categorizacao do Redis Stream.
- `src/workers/insights.worker.ts` - Consome `ai.insights_requests`, processa com IA.
- `src/lib/ai-adapter.ts` - Abstracao Anthropic/OpenRouter/Gemini/LM Studio com failover automatico (`generate` e `chat` com ferramentas; tipos em `src/lib/ai-chat/`).
- `src/lib/transaction-cache.service.ts` - Cache de categorizacoes por usuario (chave = `merchantKey` + tipo).
- `src/lib/merchant-key.ts` - `merchantKey` e `sanitizeForAi`; espelhado em `core-finance-service/src/lib/merchant-key.ts` (mantenha os dois iguais).
- `src/lib/` - Infraestrutura: Prisma, Redis, logger, AI adapter, clientes de servicos.
- `src/config/env.ts` - Validacao de variaveis de ambiente na inicializacao.
- `prisma/schema.prisma` - TransactionCache, AiInsight, FinancialInsight (`CompanyIntelligence` e legado, sem escrita).
- `src/middlewares/verify-service-token.ts` - Autenticacao service-to-service.

## Comandos

```bash
npm run dev              # Inicia o servidor de desenvolvimento com tsx watch
npm run build            # Compila TypeScript para ./build
npm start                # Executa o build de producao

npm test                 # Executa testes unitarios
npm run test:watch       # Modo watch
npm run test:coverage    # Relatorio de cobertura; use ao fechar nova funcionalidade

npx prisma migrate dev   # Aplica migracoes de desenvolvimento
npx prisma generate      # Regenera o cliente Prisma apos mudancas no schema
```

Os thresholds de cobertura estao definidos em `jest.config.js`. Nao os duplique aqui.

## Padrao de Engenharia

Todo novo desenvolvimento deve seguir Clean Code e SOLID de forma pragmatica.

Regra operacional:

- Controllers ficam finos e focados em preocupacoes HTTP.
- Services concentram regra de negocio coesa e com responsabilidade clara.
- Acesso ao provedor de IA deve passar por `aiAdapter.generate`; nunca chame clientes diretamente.
- Trate JSON de IA como nao confiavel. Extraia defensivamente e valide com Zod antes de usar.
- Workers devem usar consumer groups Redis para processamento distribuido resiliente.
- O cache do usuario deve ser verificado antes de qualquer chamada de IA; so respostas com confianca >= 0,7 sao memorizadas.
- Descricoes de extrato so saem para o provedor de IA depois de `sanitizeForAi` (CPF, CNPJ, e-mail, telefone, contas).

## Agentes e skills

Agents, skills e hooks ficam no `.claude/` da **raiz do monorepo** (comece a sessão na raiz). Fluxo
completo de uma feature: skill `dev-workflow`. Antes de commitar: skill `pre-commit`.

Skills mais usadas aqui (`.claude/skills/<nome>/SKILL.md`):

- `backend-module`: rotas, controllers, schemas Zod, services, checklist de endpoint e regras locais por serviço.
- `backend-testing`: Jest, mocks, cobertura de 90%, caminhos de negação obrigatórios.
- `ai-json-workflow`: aiAdapter, prompts, JSON de modelo, chat com os dados.
- `redis-streams-worker`: workers e produtores de Redis Streams.
- `prisma-safe-change`: schema, migrations aditivas (expand/contract), índices, enums.
- `security-review`: auth, JWT interno Ed25519, gates, rate limit, logs, tokens.
- `ops-quality`: Dockerfile, compose, gateway, CI/CD, env, health check.

Agents úteis: `backend-implementer`, `test-engineer`, `code-reviewer`, `security-reviewer`.

## Regras de Arquitetura

Os modulos ficam em `src/modules/<domain>/` e geralmente seguem:

```text
<domain>.routes.ts
<domain>.controller.ts
<domain>.schema.ts
<domain>.service.ts
<domain>.service.test.ts
```

Workers ficam em `src/workers/` e seguem o padrao de consumer group Redis.

Convencoes locais:

- Acesso ao provedor de IA deve passar por `aiAdapter.generate` (ou `aiAdapter.chat`, so no chat com ferramentas); nunca chame clientes diretamente.
- Chat: `userId` e `scope` das ferramentas vem do JWT e do pedido do front, NUNCA do modelo; schemas das ferramentas sao `.strict()` e nao tem esses campos. Ferramenta nova = entrada em `ai-service/src/modules/chat/tools/tool-catalog.ts` + endpoint de consulta nos servicos de dados.
- Trate JSON de IA como nao confiavel; extraia defensivamente e valide com Zod.
- Cache: verifique `TransactionCache` (uma consulta por lote, `getMany`) antes de chamar IA. A IA recebe blocos de `AI_CATEGORIZATION_CHUNK_SIZE` itens e responde por codigo de subcategoria, nunca por UUID.
- Workers usam XREADGROUP para garantir processamento at-least-once.
- Endpoints publicos (usuario JWT) e internos (service token) sao separados.
- Endpoints internos usam `verifyServiceToken`.

## Regras de Testes

- Testes unitarios usam Jest e mocks compartilhados.
- Mock de IA externa atraves de `aiAdapter.generate`.
- Mock de Redis para testes de workers.
- Nova funcionalidade so e considerada concluida quando `npm run test:coverage` confirma 90%.

## Regras de Seguranca

- Nao registre em log prompts de IA brutos, tokens ou respostas completas de IA.
- Valide variaveis de ambiente em `src/config/env.ts`.
- Autenticacao entre microservicos usa JWT interno de curta duracao, assinado com a chave privada
  Ed25519 propria deste servico (INTERNAL_JWT_PRIVATE_KEY) e verificado contra o mapa de chaves
  publicas confiadas (INTERNAL_JWT_PUBLIC_KEYS) com claims iss/aud/exp, via verifyServiceToken — nao
  mais um HMAC com segredo compartilhado pelos 7 servicos (achado I5, pentest 2026-09-26).
- Endpoints publicos (JWT) vs. internos (JWT interno service-to-service) claramente separados.
