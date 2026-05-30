# FinWise Backend

Backend de financas pessoais com importacao de transacoes, analytics financeiros e classificacao e insights assistidos por IA.

## Visao Geral

Este repositorio contem uma API REST em Fastify 5 construida com TypeScript, PostgreSQL, Prisma, Zod, Redis e dois provedores de IA:

- Gemini como provedor principal
- Ollama como provedor de fallback

O codigo segue uma estrutura de monolito modular por dominio de negocio. Os contratos das rotas sao validados com Zod e expostos via Swagger/OpenAPI.

Novos desenvolvimentos devem seguir Clean Code e SOLID de forma pragmatica: controllers finos, services coesos, dependencias explicitas e nenhuma abstracao especulativa.

## Principais Capacidades

- Autenticacao JWT com fluxos de access token e refresh token
- CRUD de transacoes, resumos, estatisticas e fluxos de upload e importacao
- Parse de faturas e extracao de transacoes a partir de arquivos enviados
- Analytics financeiros com regras de negocio e insights gerados por IA
- Planos de assinatura (FREE/PRO/FAMILY) com trial de 7 dias, grupos familiares e gates de feature por rota
- Orcamentos, investimentos, financiamentos, categorias e rastreamento de arquivos importados
- Logging estruturado, rate limiting, health checks e metricas Prometheus

## Stack

- Node.js
- TypeScript
- Fastify
- PostgreSQL
- Prisma
- Redis
- Zod
- Jest
- Gemini e Ollama

## Requisitos

- Node.js 22+ recomendado
- npm
- PostgreSQL
- Redis
- Chave da API Gemini para o comportamento principal de IA
- Servidor local do Ollama opcional para fallback

## Ambiente

Copie `.env.example` para `.env` e preencha os valores obrigatorios:

```bash
cp .env.example .env
```

Variaveis obrigatorias:

- `DATABASE_URL`
- `JWT_SECRET`
- `ENCRYPTION_KEY` com exatamente 32 caracteres
- `GEMINI_API_KEY`
- `REDIS_URL`
- `CORS_ORIGIN`

A aplicacao valida as variaveis de ambiente no startup em `src/config/env.ts` e falha cedo quando a configuracao esta invalida.

## Setup Local

1. Instale as dependencias:

```bash
npm install
```

2. Suba a infraestrutura compartilhada na raiz do monorepo, se necessario:

```bash
cd .. && podman compose -f docker/docker-compose.yml up -d
```

O `backend/docker-compose.yml` agora sobe apenas a aplicacao. PostgreSQL e Redis vivem no `docker/docker-compose.yml`.

3. Aplique as migrations do Prisma:

```bash
npx prisma migrate dev
```

4. Gere o Prisma Client quando o schema mudar:

```bash
npx prisma generate
```

5. Inicie a API em desenvolvimento:

```bash
npm run dev
```

Por padrao, o servidor escuta em `http://localhost:3333`.

## Comandos

```bash
npm run dev              # Inicia o servidor de desenvolvimento com tsx watch
npm run build            # Compila o TypeScript para ./build
npm start                # Executa o build de producao

npm test                 # Executa os testes unitarios dos modulos
npm run test:integration # Executa os testes de integracao
npm run test:all         # Executa toda a suite
npm run test:watch       # Executa os testes em modo watch
npm run test:coverage    # Gera relatorio de cobertura

npx prisma migrate dev   # Aplica migrations de desenvolvimento
npx prisma generate      # Regenera o Prisma Client apos mudancas no schema
npx prisma studio        # Abre o Prisma Studio
```

Os thresholds de cobertura ficam em `jest.config.js`.

## Endpoints Operacionais

- `GET /health` para status de saude
- `GET /metrics` para metricas Prometheus
- `GET /docs` para Swagger UI em desenvolvimento

Para detalhes de rotas da API, prefira `/docs` em vez de duplicar inventario de endpoints neste arquivo.

## Estrutura do Projeto

```text
src/
  app.ts
  server.ts
  config/
  lib/
  middlewares/
  modules/
  test/

prisma/
  schema.prisma
  migrations/

.claude/
  agents/
  commands/
  skills/

.agents/
  project/
```

Areas principais:

- `src/modules/` concentra dominios de negocio como `auth`, `transactions`, `analytics`, `budgets`, `invoices`, `investments`, `financings`, `categories`, `imported-files`, `privacy` e `subscriptions`
- `src/lib/` concentra infraestrutura compartilhada como Prisma, AI adapter, crypto, logger, Redis e schemas compartilhados
- `.claude/` concentra orientacao operacional para agentes, commands de revisao e skills reutilizaveis
- `.agents/project/` concentra memoria duravel do projeto, principios, decisoes e roadmap

## Notas de Arquitetura

- Runtime: Node.js com TypeScript em modo strict
- Framework HTTP: Fastify
- Validacao: Zod com `fastify-type-provider-zod`
- Persistencia: PostgreSQL via Prisma
- Cache e estado volatil: Redis
- Observabilidade: logs com Pino, correlation IDs, `/metrics`, `/health`
- Seguranca: JWT, Helmet, validacao estrita de entrada e erros publicos concisos
- Acesso a IA: toda chamada de modelo deve passar pelo `AIAdapter`
- Padrao de codigo: novos desenvolvimentos seguem Clean Code e SOLID com foco em coesao, clareza e baixo acoplamento

Limites dos modulos:

- Rotas declaram transporte e schemas
- Controllers tratam preocupacoes HTTP
- Services concentram regras de negocio e coordenacao externa
- Adapters e providers compartilhados vivem em `src/lib`

## Testes

O repositorio usa Jest para cobertura unitaria e de integracao.

- Testes unitarios focam modulos e bibliotecas compartilhadas
- Testes de integracao usam `app.inject()` para o comportamento real do ciclo de vida do Fastify
- `npm run test:coverage` cobre apenas testes unitarios; `npm run test:integration` cobre integracao com containers (Podman)
- Integracoes de IA devem ser mockadas via `aiAdapter.generate`
- Nova funcionalidade so fecha quando a suite relevante passa e `npm run test:coverage` confirma a meta global de 90%

Ao alterar autenticacao, ownership, validacao, uploads ou rate limits, adicione cobertura para caminhos de negacao junto com a mudanca.

## Guidance Para Agentes e Claude

Este repositorio mantem a orientacao de automacao em tres pontos de entrada:

- `AGENTS.md` para agentes no estilo Codex
- `CLAUDE.md` para Claude Code
- `.claude/` para guidance operacional compartilhado

Use `.claude/skills/` para fluxos especificos por tarefa, `.claude/commands/` para guardrails de revisao, `.claude/agents/` para papeis especialistas e `.agents/project/` para memoria duravel do projeto.

Ao alterar a camada de contexto, use `scripts\agent-health.cmd` para localizar referencias quebradas, rotas antigas e drift entre entrypoints.

## Notas Operacionais

- O rate limiting por rota esta habilitado em endpoints publicos sensiveis, uploads e rotas de custo com IA
- Processamento de arquivos enviados e trabalho caro de IA sao candidatos a execucao assincrona com filas
- Analytics de alto volume devem continuar migrando para agregacao no banco

## Regra de Contribuicao

Mantenha a documentacao alinhada a fonte de verdade:

- comportamento de runtime no codigo
- detalhes de comandos e thresholds em `package.json` e `jest.config.js`
- guidance de engenharia duravel em `.claude/` e `.agents/project/`
