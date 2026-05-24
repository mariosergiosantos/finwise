# AGENTS.md

Orientacoes para o Codex ao trabalhar neste repositorio de backend.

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

## Comandos de Revisao

Use estes comandos curtos como salvaguardas:

- Antes de desenhar ou iniciar a implementacao: `.claude/commands/pre-implementation.md`.
- Antes de finalizar: `.claude/commands/pre-commit.md`.
- Revisao de endpoint: `.claude/commands/api-endpoint-review.md`.
- Revisao de feature de IA: `.claude/commands/ai-feature-review.md`.
- Revisao de privacidade e LGPD: `.claude/commands/privacy-review.md`.
- Revisao de importacao de arquivos: `.claude/commands/file-import-review.md`.
- Revisao de dominio financeiro: `.claude/commands/finance-domain-review.md`.
- Revisao de runtime de integracao: `.claude/commands/integration-review.md`.
- Revisao de mudanca operacional: `.claude/commands/operational-change-review.md`.
- Revisao de governanca de contexto: `.claude/commands/context-governance-review.md`.

## Perfis de Agentes Especialistas

Ao delegar ou simular uma revisao focada, use:

- `.claude/agents/backend-implementer.md`
- `.claude/agents/test-engineer.md`
- `.claude/agents/security-reviewer.md`
- `.claude/agents/privacy-reviewer.md`
- `.claude/agents/data-prisma-reviewer.md`
- `.claude/agents/ai-workflow-reviewer.md`
- `.claude/agents/import-workflow-reviewer.md`
- `.claude/agents/finance-domain-reviewer.md`
- `.claude/agents/ops-reviewer.md`
- `.claude/agents/architecture-governance-reviewer.md`

Mantenha os agentes focados na responsabilidade de seu arquivo. Evite revisoes amplas quando uma skill ou command direcionado for suficiente.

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
- Rotas publicas, de upload, de auth e de custo de IA precisam de controles explicitos contra abuso.
- Retorne erros concisos para o cliente; mantenha diagnosticos detalhados nos logs fora de producao.

## Politica de Contexto

Os pontos de entrada sao `AGENTS.md` e `CLAUDE.md`.

Distribuicao de contexto:

- `.claude/skills/` - orientacoes procedurais e workflows por tarefa.
- `.claude/commands/` - revisoes repetiveis e checklists operacionais.
- `.claude/agents/` - papeis especialistas para execucao ou revisao focada.
- `.agents/project/` - memoria duravel, principios, decisoes, estado atual e roadmap.

Ao alterar a camada de contexto, valide com `scripts\agent-health.cmd`.

Prefira o codigo-fonte a documentacao desatualizada quando houver conflito. Se documentacao e codigo divergirem, mencione o conflito e use o codigo como fonte operacional de verdade, a menos que o usuario peca para atualizar a documentacao.
