# AGENTS.md

Orientações para agentes de IA ao trabalhar neste microservico de autenticacao.

Mantenha este arquivo pequeno. Procedimentos, agents e hooks ficam no `.claude/` da raiz do monorepo (veja "Agentes e skills" abaixo).

## Visao Geral do Projeto

Microservico de autenticacao e identidade do FinWise Hub. API REST Fastify 5 com TypeScript, PostgreSQL via Prisma, validacao Zod, testes Jest, Redis para cache de planos e consentimentos LGPD.

Caminhos principais:

- `src/app.ts` - App Fastify, plugins, handler global de erros, registro de rotas.
- `src/server.ts` - Bootstrap HTTP.
- `src/modules/auth/` - Registro, login, refresh token, me.
- `src/modules/privacy/` - LGPD: consentimentos, exportacao de dados, exclusao de conta.
- `src/modules/internal/` - Endpoints service-to-service para verificacao de usuario.
- `src/workers/billing-events.worker.ts` - Consome `billing.plan_updated` e invalida cache.
- `src/lib/` - Infraestrutura: Prisma, Redis, logger, plan-cache, billing-service.client.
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
```

Os thresholds de cobertura estao definidos em `jest.config.js`. Nao os duplique aqui.

Os scripts de teste rodam o Jest com `node --experimental-vm-modules` (o `@fastify/cookie` >= 11.1 usa `import()` dinamico). Use `npm test`/`npm run test:coverage`; `npx jest` puro falha sem a flag.

## Padrao de Engenharia

Todo novo desenvolvimento deve seguir Clean Code e SOLID de forma pragmatica.

Regra operacional:

- Controllers ficam finos e focados em preocupacoes HTTP.
- Services concentram regra de negocio coesa e com responsabilidade clara.
- Dependencias e efeitos externos devem ser explicitos.
- Abstracoes novas so entram quando removem repeticao real ou isolam complexidade real.
- Nomes devem ser claros; funcoes e blocos devem permanecer pequenos; codigo morto ou especulativo deve ser removido.

## Agentes e skills

Agents, skills e hooks ficam no `.claude/` da **raiz do monorepo** (comece a sessão na raiz). Fluxo
completo de uma feature: skill `dev-workflow`. Antes de commitar: skill `pre-commit`.

Skills mais usadas aqui (`.claude/skills/<nome>/SKILL.md`):

- `backend-module`: rotas, controllers, schemas Zod, services, checklist de endpoint e regras locais por serviço.
- `backend-testing`: Jest, mocks, cobertura de 90%, caminhos de negação obrigatórios.
- `lgpd-privacy`: consentimento, export, exclusão e purge; dado pessoal novo.
- `security-review`: auth, JWT interno Ed25519, gates, rate limit, logs, tokens.
- `prisma-safe-change`: schema, migrations aditivas (expand/contract), índices, enums.
- `redis-streams-worker`: workers e produtores de Redis Streams.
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
- Schemas compartilhados pertencem a `src/lib/schemas.ts`.
- Todo acesso ao Prisma usa o singleton de `src/lib/prisma.ts`.
- Dados do usuario devem ser escopados por `userId` em leituras, atualizacoes e exclusoes.
- Usuarios tem `deletedAt`; toda leitura de usuario autenticado deve checar se `deletedAt` e nulo.
- Rotas protegidas usam `verifyJWT`; endpoints internos usam `verifyServiceToken`.
- Cache de planos em Redis deve ser invalidado via worker quando `billing.plan_updated` chegar.

## Regras de Testes

- Testes unitarios usam Jest e mocks compartilhados.
- Testes de integracao usam `app.inject()` do Fastify.
- Nova funcionalidade so e considerada concluida quando `npm run test:coverage` confirma 90%.
- Adicione testes para caminhos de negacao ao alterar auth, ownership, validacao e rate limits.

## Regras de Seguranca

- Nao registre em log senhas, JWTs, refresh tokens, chaves de criptografia ou identificadores sensiveis.
- Valide input de requisicoes com Zod na fronteira da rota.
- Valide variaveis de ambiente em `src/config/env.ts` e mantenha `.env.example` alinhado.
- JWT_SECRET e REFRESH_TOKEN_SECRET devem ter no minimo 32 caracteres.
- Autenticacao entre microservicos usa JWT interno de curta duracao, assinado com a chave privada
  Ed25519 propria deste servico (INTERNAL_JWT_PRIVATE_KEY) e verificado contra o mapa de chaves
  publicas confiadas (INTERNAL_JWT_PUBLIC_KEYS) com claims iss/aud/exp, via verifyServiceToken — nao
  mais um HMAC com segredo compartilhado pelos 7 servicos (achado I5, pentest 2026-09-26).
- Retorne erros concisos para o cliente; mantenha diagnosticos detalhados nos logs fora de producao.
