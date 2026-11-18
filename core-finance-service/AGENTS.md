# AGENTS.md

Orientações para agentes de IA ao trabalhar neste microservico de financas.

Mantenha este arquivo pequeno. Procedimentos, agents e hooks ficam no `.claude/` da raiz do monorepo (veja "Agentes e skills" abaixo).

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

## Agentes e skills

Agents, skills e hooks ficam no `.claude/` da **raiz do monorepo** (comece a sessão na raiz). Fluxo
completo de uma feature: skill `dev-workflow`. Antes de commitar: skill `pre-commit`.

Skills mais usadas aqui (`.claude/skills/<nome>/SKILL.md`):

- `backend-module`: rotas, controllers, schemas Zod, services, checklist de endpoint e regras locais por serviço.
- `backend-testing`: Jest, mocks, cobertura de 90%, caminhos de negação obrigatórios.
- `finance-domain-rules`: cálculos de dinheiro, analytics, orçamentos, metas, fatura, patrimônio.
- `ai-json-workflow`: aiAdapter, prompts, JSON de modelo, chat com os dados.
- `file-import-workflow`: upload, parsing de fatura, importação, conciliação.
- `prisma-safe-change`: schema, migrations aditivas (expand/contract), índices, enums.
- `lgpd-privacy`: consentimento, export, exclusão e purge; dado pessoal novo.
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
