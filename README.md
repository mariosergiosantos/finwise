# FinWise Backend

Backend de finanças pessoais com importação de transações, analytics financeiros e classificação/insights assistidos por IA.

## Visão Geral

Este repositório contém uma API REST em Fastify 5 construída com TypeScript, PostgreSQL, Prisma, Zod, Redis e dois provedores de IA:

- Gemini como provedor principal
- Ollama como provedor de fallback

O código segue uma estrutura de monólito modular por domínio de negócio. Os contratos das rotas são validados com Zod e expostos via Swagger/OpenAPI.

## Principais Capacidades

- Autenticação JWT com fluxos de access token e refresh token
- CRUD de transações, resumos, estatísticas e fluxos de upload/importação
- Parse de faturas e extração de transações a partir de arquivos enviados
- Analytics financeiros com regras de negócio e insights gerados por IA
- Orçamentos, investimentos, financiamentos, categorias e rastreamento de arquivos importados
- Logging estruturado, rate limiting, health checks e métricas Prometheus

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

Copie `.env.example` para `.env` e preencha os valores obrigatórios:

```bash
cp .env.example .env
```

Variáveis obrigatórias:

- `DATABASE_URL`
- `JWT_SECRET`
- `ENCRYPTION_KEY` com exatamente 32 caracteres
- `GEMINI_API_KEY`
- `REDIS_URL`
- `CORS_ORIGIN`

A aplicação valida as variáveis de ambiente no startup em `src/config/env.ts` e falha cedo quando a configuração está inválida.

## Setup Local

1. Instale as dependências:

```bash
npm install
```

2. Suba a infraestrutura local, se necessário:

```bash
docker-compose up -d
```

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

Por padrão, o servidor escuta em `http://localhost:3333`.

## Comandos

```bash
npm run dev              # Inicia o servidor de desenvolvimento com tsx watch
npm run build            # Compila o TypeScript para ./build
npm start                # Executa o build de produção

npm test                 # Executa os testes unitários dos módulos
npm run test:integration # Executa os testes de integração
npm run test:all         # Executa toda a suíte
npm run test:watch       # Executa os testes em modo watch
npm run test:coverage    # Gera relatório de cobertura

npx prisma migrate dev   # Aplica migrations de desenvolvimento
npx prisma generate      # Regenera o Prisma Client após mudanças no schema
npx prisma studio        # Abre o Prisma Studio
```

Os thresholds de cobertura ficam em `jest.config.js`.

## Endpoints Operacionais

- `GET /health` para status de saúde
- `GET /metrics` para métricas Prometheus
- `GET /docs` para Swagger UI em desenvolvimento

Para detalhes de rotas da API, prefira `/docs` em vez de duplicar inventário de endpoints neste arquivo.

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

.agents/
  skills/
  checklists/
  agents/
  project/
```

Áreas principais:

- `src/modules/` concentra domínios de negócio como `auth`, `transactions`, `analytics`, `budgets`, `invoices`, `investments`, `financings`, `categories` e `imported-files`
- `src/lib/` concentra infraestrutura compartilhada como Prisma, AI adapter, crypto, logger, Redis e schemas compartilhados
- `.agents/` concentra guidance durável para agentes, skills reutilizáveis, checklists de revisão e memória do projeto

## Notas de Arquitetura

- Runtime: Node.js com TypeScript em modo strict
- Framework HTTP: Fastify
- Validação: Zod com `fastify-type-provider-zod`
- Persistência: PostgreSQL via Prisma
- Cache e estado volátil: Redis
- Observabilidade: logs com Pino, correlation IDs, `/metrics`, `/health`
- Segurança: JWT, Helmet, validação estrita de entrada e erros públicos concisos
- Acesso a IA: toda chamada de modelo deve passar pelo `AIAdapter`

Limites dos módulos:

- Rotas declaram transporte e schemas
- Controllers tratam preocupações HTTP
- Services concentram regras de negócio e coordenação externa
- Adapters/providers compartilhados vivem em `src/lib`

## Testes

O repositório usa Jest para cobertura unitária e de integração.

- Testes unitários focam módulos e bibliotecas compartilhadas
- Testes de integração usam `app.inject()` para o comportamento real do ciclo de vida do Fastify
- Integrações de IA devem ser mockadas via `aiAdapter.generate`

Ao alterar autenticação, ownership, validação, uploads ou rate limits, adicione cobertura para caminhos de negação junto com a mudança.

## Guidance Para Agentes e Claude

Este repositório mantém a orientação de automação em três pontos de entrada:

- `AGENTS.md` para agentes no estilo Codex
- `CLAUDE.md` para Claude Code
- `.agents/` para guidance compartilhado e reutilizável do projeto

Use `.agents/skills/` para fluxos específicos por tarefa, `.agents/checklists/` para guardrails de revisão, `.agents/agents/` para papéis especialistas e `.agents/project/` para memória durável do projeto.

## Notas Operacionais

- O rate limiting por rota está habilitado em endpoints públicos sensíveis, uploads e rotas de custo com IA
- Processamento de arquivos enviados e trabalho caro de IA são candidatos a execução assíncrona com filas
- Analytics de alto volume devem continuar migrando para agregação no banco

## Regra de Contribuição

Mantenha a documentação alinhada à fonte de verdade:

- comportamento de runtime no código
- detalhes de comandos e thresholds em `package.json` e `jest.config.js`
- guidance de engenharia durável em `.agents/`
