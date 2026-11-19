# AGENTS.md

Orientações para agentes de IA ao trabalhar neste microservico administrativo.

Mantenha este arquivo pequeno. Procedimentos, agents e hooks ficam no `.claude/` da raiz do monorepo (veja "Agentes e skills" abaixo).

## Visao Geral do Projeto

Microservico administrativo do FinWise Hub. API REST Fastify 5 com TypeScript, PostgreSQL separado (admin_db) via Prisma, validacao Zod, testes Jest e Redis para refresh tokens de admin. Gerencia administradores, planos, promocoes, cupons, usuarios finais e categorias padrao com auditoria completa.

IMPORTANTE: Este servico usa banco de dados e JWT_SECRET SEPARADOS dos usuarios finais. Um token de usuario final NAO e aceito aqui.

Caminhos principais:

- `src/app.ts` - App Fastify, plugins, handler global de erros, registro de rotas.
- `src/server.ts` - Bootstrap HTTP.
- `src/modules/admin-auth/` - Autenticacao de admins: login, refresh, logout.
- `src/modules/plans/` - CRUD de planos via billing-service.
- `src/modules/promotions/` - Gestao de promocoes via billing-service.
- `src/modules/admin-users/` - Gestao de usuarios finais (override de assinatura).
- `src/modules/admins/` - CRUD de administradores (roles: SUPERADMIN/SUPPORT).
- `src/modules/default-categories/` - Categorias padrao do sistema.
- `src/lib/audit.ts` - Funcao `logAdminAction()` para auditoria de todas as operacoes.
- `src/lib/redis.ts` - Cliente Redis para refresh tokens de admin.
- `src/middlewares/verify-admin-jwt.ts` - Middleware JWT para admins.
- `src/lib/` - Infraestrutura: Prisma, Redis, logger.
- `src/config/env.ts` - Validacao de variaveis de ambiente na inicializacao.
- `prisma/schema.prisma` - AdminUser, AdminAuditLog.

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

Os scripts de teste rodam o Jest com `node --experimental-vm-modules` (o `@fastify/cookie` >= 11.1 usa `import()` dinamico). Use `npm test`/`npm run test:coverage`; `npx jest` puro falha sem a flag.

## Padrao de Engenharia

Todo novo desenvolvimento deve seguir Clean Code e SOLID de forma pragmatica.

Regra operacional:

- Controllers ficam finos e focados em preocupacoes HTTP.
- Services concentram regra de negocio coesa.
- Toda operacao administrativa deve ser registrada via `logAdminAction()`.
- Operacoes destrutivas requerem role SUPERADMIN.
- Abstracoes novas so entram quando removem repeticao real.

## Agentes e skills

Agents, skills e hooks ficam no `.claude/` da **raiz do monorepo** (comece a sessão na raiz). Fluxo
completo de uma feature: skill `dev-workflow`. Antes de commitar: skill `pre-commit`.

Skills mais usadas aqui (`.claude/skills/<nome>/SKILL.md`):

- `backend-module`: rotas, controllers, schemas Zod, services, checklist de endpoint e regras locais por serviço.
- `backend-testing`: Jest, mocks, cobertura de 90%, caminhos de negação obrigatórios.
- `security-review`: auth, JWT interno Ed25519, gates, rate limit, logs, tokens.
- `prisma-safe-change`: schema, migrations aditivas (expand/contract), índices, enums.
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

- Toda operacao de escrita chama `logAdminAction()` para auditoria.
- Operacoes destrutivas verificam role SUPERADMIN antes de executar.
- Controllers tratam preocupacoes HTTP: parse do input, obtem admin ID, chamam service e enviam resposta.
- Services contem logica de negocio reutilizavel.
- Todo acesso ao Prisma usa o singleton de `src/lib/prisma.ts`.
- Endpoints protegidos usam `verifyAdminJWT`; operacoes SUPERADMIN usam `requireSuperAdmin`.
- CORS restritivo: apenas origens em ADMIN_PORTAL_ORIGINS sao aceitas.

## Regras de Testes

- Testes unitarios usam Jest e mocks compartilhados.
- Testes de integracao usam `app.inject()` do Fastify.
- Nova funcionalidade so e considerada concluida quando `npm run test:coverage` confirma 90%.
- Adicione testes para: SUPPORT tentando operacao SUPERADMIN (deve receber 403), token invalido, auditoria registrada.

## Regras de Seguranca

- ADMIN_JWT_SECRET deve ser diferente do JWT_SECRET dos usuarios finais.
- Token de admin: 8h de validade.
- Nao registre em log senhas, tokens ou identificadores sensiveis.
- Valide input de requisicoes com Zod na fronteira da rota.
- Rate limiting em todas as rotas de auth de admin.
- CORS restritivo: apenas ADMIN_PORTAL_ORIGINS aceitos.
