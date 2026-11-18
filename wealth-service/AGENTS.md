# AGENTS.md

Orientações para agentes de IA ao trabalhar neste microservico de patrimonio.

Mantenha este arquivo pequeno. Procedimentos, agents e hooks ficam no `.claude/` da raiz do monorepo (veja "Agentes e skills" abaixo).

## Visao Geral do Projeto

Microservico de patrimonio do FinWise Hub. API REST Fastify 5 com TypeScript, PostgreSQL via Prisma, validacao Zod e testes Jest. Gerencia investimentos, financiamentos e instituicoes financeiras dos usuarios.

Caminhos principais:

- `src/app.ts` - App Fastify, plugins, handler global de erros, registro de rotas.
- `src/server.ts` - Bootstrap HTTP.
- `src/modules/investments/` - CRUD de investimentos com tipos e status.
- `src/modules/financings/` - CRUD de financiamentos com parcelas e taxa de juros.
- `src/modules/institutions/` - CRUD de instituicoes financeiras e produtos.
- `src/modules/ai-tools/` - Consultas somente leitura do chat com os dados (`/internal/ai-tools/investments` e `/financings`, so emissor `ai-service`), com escopo validado por `resolveDataScope`.
- `src/middlewares/verify-jwt.ts` - Middleware de verificacao JWT.
- `src/middlewares/verify-service-token.ts` - Middleware service-to-service.
- `src/lib/` - Infraestrutura: Prisma, logger, schemas, `data-scope.ts` (visao familiar) e cliente do billing-service (JWT interno).
- `src/config/env.ts` - Validacao de variaveis de ambiente na inicializacao.
- `prisma/schema.prisma` - Schema do banco de dados.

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
npm run seed             # Executa seed inicial de dados
```

Os thresholds de cobertura estao definidos em `jest.config.js`. Nao os duplique aqui.

## Padrao de Engenharia

Todo novo desenvolvimento deve seguir Clean Code e SOLID de forma pragmatica.

Regra operacional:

- Controllers ficam finos e focados em preocupacoes HTTP.
- Services concentram regra de negocio coesa e com responsabilidade clara.
- Dependencias e efeitos externos devem ser explicitos.
- Abstracoes novas so entram quando removem repeticao real ou isolam complexidade real.
- Nomes devem ser claros; funcoes e blocos devem permanecer pequenos.

## Agentes e skills

Agents, skills e hooks ficam no `.claude/` da **raiz do monorepo** (comece a sessão na raiz). Fluxo
completo de uma feature: skill `dev-workflow`. Antes de commitar: skill `pre-commit`.

Skills mais usadas aqui (`.claude/skills/<nome>/SKILL.md`):

- `backend-module`: rotas, controllers, schemas Zod, services, checklist de endpoint e regras locais por serviço.
- `backend-testing`: Jest, mocks, cobertura de 90%, caminhos de negação obrigatórios.
- `finance-domain-rules`: cálculos de dinheiro, analytics, orçamentos, metas, fatura, patrimônio.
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

Convencoes locais:

- Rotas declaram hooks Fastify, schemas Zod, metadados OpenAPI e handlers de controller.
- Controllers tratam preocupacoes HTTP: parse do input, obtem `request.user.sub`, chamam service ou Prisma e enviam resposta.
- Services contem logica de negocio reutilizavel ou complexa.
- Todo acesso ao Prisma usa o singleton de `src/lib/prisma.ts`.
- Dados do usuario devem ser escopados por `userId` em leituras, atualizacoes e exclusoes.
- Rotas protegidas usam `verifyJWT`; endpoints internos usam `verifyServiceToken`.

## Regras de Testes

- Testes unitarios usam Jest e mocks compartilhados.
- Testes de integracao usam `app.inject()` do Fastify.
- Nova funcionalidade so e considerada concluida quando `npm run test:coverage` confirma 90%.
- Adicione testes para caminhos de negacao: ownership violado, enum invalido, status invalido.

## Regras de Seguranca

- Nao registre em log senhas, JWTs ou identificadores sensiveis.
- Valide input de requisicoes com Zod na fronteira da rota.
- Valide variaveis de ambiente em `src/config/env.ts`.
- Retorne erros concisos para o cliente; mantenha diagnosticos detalhados nos logs fora de producao.
