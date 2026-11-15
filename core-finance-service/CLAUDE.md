# CLAUDE.md

Orientacoes para o Claude Code ao trabalhar neste microservico de financas.

Mantenha este arquivo pequeno. A camada procedural canonica fica em `.claude/`; a memoria duravel do projeto fica em `.agents/project/`.

## Visao Geral do Projeto

Microservico central de financas do FinWise Hub. API REST Fastify 5 com TypeScript, PostgreSQL via Prisma, validacao Zod, testes Jest, Redis para cache e feature gates, IA via Gemini (fallback LM Studio) para categorizacao de transacoes e insights financeiros.

Caminhos principais:

- `src/app.ts` - App Fastify, plugins, handler global de erros, registro de rotas.
- `src/server.ts` - Bootstrap HTTP.
- `src/modules/transactions/` - CRUD de transacoes, categorizacao por IA.
- `src/modules/categories/` - CRUD de categorias hierarquicas.
- `src/modules/categorization/` - Regras aprendidas do usuario, `TransactionCategorizer` (regras -> IA) e manutencao em segundo plano.
- `src/modules/budgets/` - CRUD de orcamentos mensais por categoria.
- `src/modules/imported-files/` - Historico e gestao de importacoes.
- `src/modules/invoices/` - Parse de faturas PDF com IA.
- `src/modules/analytics/` - BI: resumos, regra 50-30-20, insights.
- `src/modules/internal/` - Endpoints service-to-service.
- `src/modules/ai-tools/` - Consultas somente leitura do chat com os dados (`/internal/ai-tools/*`, so emissor `ai-service`): todo numero e calculado aqui, em centavos; o escopo (self/family/membro) e validado por `resolveDataScope`.
- `src/workers/billing-events.worker.ts` - Consome `billing.plan_updated`, invalida feature gates.
- `src/lib/ai-adapter.ts` - Abstracao Gemini/LM Studio com failover automatico.
- `src/lib/file-parser.ts` - Parser de PDF/CSV para extracao de transacoes.
- `src/lib/` - Infraestrutura: Prisma, Redis, logger, AI adapter, schemas, clientes de servicos.
- `src/config/env.ts` - Validacao de variaveis de ambiente na inicializacao.
- `prisma/schema.prisma` - Schema do banco de dados.
- `src/middlewares/check-feature.ts` - Middleware de feature gate via billing-service.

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
npx prisma studio        # Abre o Prisma Studio
```

Os thresholds de cobertura estao definidos em `jest.config.js`. Nao os duplique aqui.

## Padrao de Engenharia

Todo novo desenvolvimento deve seguir Clean Code e SOLID de forma pragmatica.

Regra operacional:

- Controllers ficam finos e focados em preocupacoes HTTP.
- Services concentram regra de negocio coesa e com responsabilidade clara.
- Dependencias e efeitos externos devem ser explicitos.
- Abstracoes novas so entram quando removem repeticao real ou isolam complexidade real.
- Acesso ao provedor de IA deve passar por `aiAdapter.generate`; nunca chame clientes de provedores diretamente dos modulos.
- Trate JSON de IA como nao confiavel. Extraia defensivamente e valide antes de usar.

## Roteamento de Skills

Antes de editar, carregue a skill de menor escopo relevante em `.claude/skills/`:

- Modulos, rotas, controllers, schemas, services e comportamento de endpoints:
  leia `.claude/skills/service-module.md`.
- Prompts de IA, chamadas ao AIAdapter, parsing de JSON de modelos, categorizacao e insights:
  leia `.claude/skills/ai-json-workflow.md`.
- Calculos financeiros, analytics, orcamentos, categorias, regra 50-30-20 e resumos:
  leia `.claude/skills/financial-domain-rules.md`.
- Uploads de arquivos, parsing de faturas, parsing CSV/PDF e importacao de transacoes:
  leia `.claude/skills/file-import-workflow.md`.
- Schema Prisma, migracoes, relacoes, indices e seguranca de queries Prisma:
  leia `.claude/skills/prisma-safe-change.md`.
- Autenticacao, autorizacao, variaveis de ambiente, secrets, feature gates e rate limits:
  leia `.claude/skills/security-review.md`.
- Estrategia Jest, mocks, testes e gaps de cobertura:
  leia `.claude/skills/testing-workflow.md`.
- CI/CD, Docker, scripts npm, health checks e prontidao operacional:
  leia `.claude/skills/operations-quality.md`.
- Memoria do projeto, decisoes, roadmap, AGENTS.md, CLAUDE.md e governanca:
  leia `.claude/skills/project-governance.md`.

## Sub-agentes Especialistas

Os agentes em `.claude/agents/` sao descobertos e acionados automaticamente pelo Claude Code conforme o contexto da tarefa:

| Agente | Quando acionar |
|---|---|
| `service-implementer` | Criar ou modificar rotas, controllers, schemas Zod, services em `src/modules` ou `src/lib` |
| `test-engineer` | Escrever, corrigir ou revisar testes Jest, cobertura |
| `security-reviewer` | Mudancas em auth, JWT, feature gates, uploads, rate limits, logs e variaveis de ambiente |
| `ai-workflow-reviewer` | Prompts de IA, AIAdapter, parsing de JSON de IA, categorizacao e insights |
| `finance-domain-reviewer` | Calculos financeiros, analytics, orcamentos, regra 50-30-20, categorias |
| `import-workflow-reviewer` | Upload de arquivos, parsing de faturas, CSV/PDF, importacao de transacoes |
| `data-prisma-reviewer` | Schema Prisma, migracoes, queries, relacoes, indices |
| `ops-reviewer` | CI/CD, Docker, health checks, metricas, dependencias |
| `architecture-governance-reviewer` | CLAUDE.md, AGENTS.md, principios de arquitetura, decisoes e governanca |

## Slash Commands

| Comando | Quando usar |
|---|---|
| `/pre-implementation` | Antes de desenhar ou iniciar a implementacao |
| `/pre-commit` | Antes de finalizar ou commitar mudancas |
| `/api-endpoint-review` | Ao adicionar ou alterar um endpoint |
| `/ai-feature-review` | Ao adicionar ou alterar um fluxo de IA |
| `/finance-domain-review` | Ao alterar analytics, orcamentos ou logica monetaria |
| `/file-import-review` | Ao alterar upload, parser ou importacao de transacoes |
| `/operational-change-review` | Ao alterar CI, Docker, scripts ou dependencias |
| `/context-governance-review` | Ao alterar agentes, commands, skills ou documentacao |

## Regras de Arquitetura

Os modulos ficam em `src/modules/<domain>/` e geralmente seguem:

```text
<domain>.routes.ts
<domain>.controller.ts
<domain>.schema.ts
<domain>.service.ts
<domain>.controller.test.ts
<domain>.service.test.ts
```

Convencoes locais:

- Rotas declaram hooks Fastify, schemas Zod, metadados OpenAPI e handlers de controller.
- Controllers tratam preocupacoes HTTP: parse do input, obtem `request.user.sub`, chamam service ou Prisma e enviam resposta.
- Services contem logica de negocio reutilizavel ou complexa.
- Acesso ao provedor de IA deve passar por `aiAdapter.generate`; nunca chame clientes diretamente dos modulos.
- Trate JSON de IA como nao confiavel; extraia defensivamente e valide com Zod antes de usar.
- Feature gates verificados via middleware `check-feature.ts` ou inline antes de chamar IA.
- Dados do usuario devem ser escopados por `userId` em leituras, atualizacoes e exclusoes.
- Rotas protegidas usam `verifyJWT`; endpoints internos usam `verifyServiceToken`.

## Regras de Testes

- Testes unitarios usam Jest e mocks compartilhados.
- Testes de integracao usam `app.inject()` do Fastify.
- Mock de IA externa atraves de `aiAdapter.generate`.
- Nova funcionalidade so e considerada concluida quando `npm run test:coverage` confirma 90%.
- Adicione testes para caminhos de negacao: feature gate negado, IA indisponivel, arquivo invalido.

## Regras de Seguranca

- Nao registre em log senhas, JWTs, prompts de IA brutos ou conteudo de arquivos enviados.
- Valide input de requisicoes com Zod na fronteira da rota.
- Valide variaveis de ambiente em `src/config/env.ts`.
- Rotas de upload e de custo de IA precisam de controles de abuso e feature gate.
- Retorne erros concisos para o cliente; mantenha diagnosticos detalhados nos logs fora de producao.

## Politica de Contexto

Os pontos de entrada sao `CLAUDE.md` e `AGENTS.md`.

Distribuicao de contexto:

- `.claude/skills/` - orientacoes procedurais e workflows por tarefa.
- `.claude/commands/` - revisoes repetiveis e checklists operacionais.
- `.claude/agents/` - papeis especialistas para execucao ou revisao focada.
- `.agents/project/` - memoria duravel, principios, decisoes, estado atual e roadmap.

Prefira o codigo-fonte a documentacao desatualizada quando houver conflito.
