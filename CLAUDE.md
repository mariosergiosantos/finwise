# CLAUDE.md

Orientacoes para o Claude Code ao trabalhar neste repositorio de backend.

Mantenha este arquivo pequeno. A camada procedural canonica fica em `.claude/`; a memoria duravel do projeto fica em `.agents/project/`.

## Visao Geral do Projeto

API REST Fastify 5 com TypeScript, PostgreSQL via Prisma, validacao Zod, testes Jest e funcionalidades de IA atraves do Gemini com fallback para Ollama.

Caminhos principais:

- `src/app.ts` - App Fastify, plugins, handler global de erros, registro de rotas.
- `src/server.ts` - Bootstrap HTTP.
- `src/modules/` - Modulos de dominio.
- `src/lib/` - Infraestrutura compartilhada: Prisma, AI adapter, logger, crypto, schemas, cache, file parser.
- `src/config/env.ts` - Validacao de variaveis de ambiente na inicializacao.
- `prisma/schema.prisma` - Schema do banco de dados.
- `src/test/mocks/` - Mocks Jest compartilhados.
- `src/modules/privacy/` - Modulo LGPD: consentimentos, exportacao de dados e exclusao de conta.
- `src/modules/subscriptions/` - Dominio de planos e assinaturas: FREE/PRO/FAMILY, gates de feature, grupos familiares.

## Comandos

```bash
npm run dev              # Inicia o servidor de desenvolvimento com tsx watch
npm run build            # Compila TypeScript para ./build
npm start                # Executa o build de producao

npm test                 # Executa testes unitarios dos modulos
npm run test:integration # Executa testes de integracao
npm run test:all         # Executa todos os testes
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
- Nomes devem ser claros; funcoes e blocos devem permanecer pequenos; codigo morto ou especulativo deve ser removido.

## Roteamento de Skills

Antes de editar, carregue a skill de menor escopo relevante em `.claude/skills/`:

- Modulos backend, rotas, controllers, schemas, services e comportamento de endpoints:
  leia `.claude/skills/backend-module.md`.
- Prompts de IA, chamadas ao AIAdapter, parsing de JSON de modelos, categorizacao, parsing de notas fiscais e insights:
  leia `.claude/skills/ai-json-workflow.md`.
- Fluxos LGPD, consentimentos, exportacao de dados, exclusao de conta, `deletedAt` e bloqueios por consentimento de IA:
  leia `.claude/skills/privacy-workflow.md`.
- Schema Prisma, migracoes, relacoes, indices e seguranca de queries Prisma:
  leia `.claude/skills/prisma-safe-change.md`.
- Autenticacao, autorizacao, variaveis de ambiente, secrets, uploads, logs e rate limits:
  leia `.claude/skills/security-review.md`.
- Estrategia Jest, mocks, testes de integracao e gaps de cobertura:
  leia `.claude/skills/testing-workflow.md`.
- Runtime real de integracao com Podman, Postgres, Redis, WireMock e `jest.integration.config.js`:
  leia `.claude/skills/integration-runtime.md`.
- Uploads de arquivos, parsing de notas fiscais, parsing CSV/PDF, arquivos importados e importacao de transacoes:
  leia `.claude/skills/file-import-workflow.md`.
- Pipeline de categorizacao transacional com cache em camadas, `TransactionCache`, `CompanyIntelligence` e call-sites cruzados:
  leia `.claude/skills/transactions-ai-cache.md`.
- Calculos financeiros, analytics, orcamentos, categorias, resumos de transacoes, investimentos e financiamentos:
  leia `.claude/skills/financial-domain-rules.md`.
- CI/CD, Docker, scripts npm, health checks, metricas e prontidao operacional:
  leia `.claude/skills/operations-quality.md`.
- Memoria do projeto, notas ADR/RFC, roadmap, AGENTS.md, CLAUDE.md, layout de contexto e governanca:
  leia `.claude/skills/project-governance.md`.

Use as referencias dentro de cada skill somente quando necessario.

## Sub-agentes Especialistas

Os agentes em `.claude/agents/` sao descobertos e acionados automaticamente pelo Claude Code conforme o contexto da tarefa:

| Agente | Quando acionar |
|---|---|
| `backend-implementer` | Criar ou modificar rotas, controllers, schemas Zod, services em `src/modules` ou `src/lib` |
| `test-engineer` | Escrever, corrigir ou revisar testes Jest e integracao, cobertura |
| `security-reviewer` | Mudancas em auth, JWT, uploads, rate limits, logs, variaveis de ambiente, LGPD e privacidade |
| `privacy-reviewer` | Consentimentos LGPD, exportacao de dados, exclusao de conta, downloads expiram, `deletedAt` e processamento por IA condicionado a consentimento |
| `data-prisma-reviewer` | Schema Prisma, migracoes, queries, relacoes, indices |
| `ai-workflow-reviewer` | Prompts de IA, AIAdapter, parsing de JSON, categorizacao, insights |
| `import-workflow-reviewer` | Upload, parsing de NF, CSV/PDF, importacao de transacoes |
| `finance-domain-reviewer` | Calculos financeiros, analytics, orcamentos, investimentos |
| `ops-reviewer` | CI/CD, Docker, health checks, metricas, dependencias |
| `architecture-governance-reviewer` | CLAUDE.md, AGENTS.md, principios de arquitetura, decisoes, roadmap e governanca de contexto |

## Slash Commands

| Comando | Quando usar |
|---|---|
| `/pre-implementation` | Antes de desenhar ou iniciar a implementacao |
| `/pre-commit` | Antes de finalizar ou commitar mudancas |
| `/api-endpoint-review` | Ao adicionar ou alterar um endpoint |
| `/ai-feature-review` | Ao adicionar ou alterar um fluxo de IA |
| `/privacy-review` | Ao alterar consentimentos, exportacao de dados, exclusao de conta ou uso de IA condicionado a privacidade |
| `/file-import-review` | Ao alterar upload, parser ou importacao de transacoes |
| `/finance-domain-review` | Ao alterar analytics, orcamentos ou logica monetaria |
| `/integration-review` | Ao alterar runtime de integracao, helpers de containers, WireMock, Redis ou o fluxo oficial com Podman |
| `/operational-change-review` | Ao alterar CI, Docker, scripts ou dependencias |
| `/context-governance-review` | Ao alterar agentes, commands, skills, AGENTS.md, CLAUDE.md ou documentacao de projeto |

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
- Services contem logica de negocio reutilizavel ou complexa e devem usar `@Logged` quando relevante.
- Schemas compartilhados pertencem a `src/lib/schemas.ts`.
- Todo acesso ao Prisma usa o singleton de `src/lib/prisma.ts`.
- Dados do usuario devem ser escopados por `userId` em leituras, atualizacoes e exclusoes.
- Usuarios tem `deletedAt`; toda leitura de usuario autenticado deve checar se `deletedAt` e nulo antes de responder.
- Rotas protegidas usam `verifyJWT`.
- Acesso ao provedor de IA deve passar por `aiAdapter.generate`; nunca chame clientes de provedores diretamente dos modulos.
- Trate JSON de IA como nao confiavel. Extraia defensivamente e valide antes de usar.

## Regras de Testes

- Testes unitarios usam Jest e mocks compartilhados de `src/test/mocks/`.
- Testes de integracao usam `app.inject()` do Fastify para ciclo de vida de rotas, hooks de auth, schemas, rate limits, uploads e comportamento global de erros.
- Mock de IA externa atraves de `aiAdapter.generate`.
- Nova funcionalidade so e considerada concluida quando a suite relevante passa e `npm run test:coverage` confirma a meta operacional de 90% para a entrega.
- Adicione testes para caminhos de negacao ao alterar auth, ownership, validacao, uploads ou rate limits.
- Execute o teste de menor escopo util primeiro, depois `npm run build` quando contratos TypeScript mudarem.

## Regras de Seguranca

- Nao registre em log senhas, JWTs, refresh tokens, chaves de criptografia, arquivos enviados brutos, prompts de IA brutos ou identificadores sensiveis de contas.
- Valide input de requisicoes com Zod na fronteira da rota.
- Valide variaveis de ambiente em `src/config/env.ts` e mantenha `.env.example` alinhado.
- `EXPORT_DIR` deve ser definido em producao; o default `os.tmpdir()` nao persiste entre reinicializacoes.
- Rotas publicas, de upload, de auth e de custo de IA precisam de controles explicitos contra abuso.
- Retorne erros concisos para o cliente; mantenha diagnosticos detalhados nos logs fora de producao.

## Politica de Contexto

Os pontos de entrada sao `CLAUDE.md` e `AGENTS.md`.

Distribuicao de contexto:

- `.claude/skills/` - orientacoes procedurais e workflows por tarefa.
- `.claude/commands/` - revisoes repetiveis e checklists operacionais.
- `.claude/agents/` - papeis especialistas para execucao ou revisao focada.
- `.agents/project/` - memoria duravel, principios, decisoes, estado atual e roadmap.

Ao alterar a camada de contexto, valide com `scripts\agent-health.cmd`.

Prefira o codigo-fonte a documentacao desatualizada quando houver conflito.
