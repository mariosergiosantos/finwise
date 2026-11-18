---
name: backend-module
description: Use ao criar ou alterar rotas Fastify, controllers, schemas Zod, services ou src/lib em qualquer microserviço backend (auth, billing, core-finance, wealth, admin, ai, notification). Inclui o checklist de revisão de endpoint e as regras locais de cada serviço.
---

# Módulo de serviço backend

Siga o formato dos módulos que já existem antes de inventar abstração. Leia o `AGENTS.md` do serviço
antes de editar.

## Estrutura do módulo

```text
src/modules/<domínio>/
  <domínio>.routes.ts       hooks, schemas Zod, metadados OpenAPI, handler
  <domínio>.controller.ts   só HTTP: parse do input, request.user.sub, chama o service, responde
  <domínio>.schema.ts       schemas Zod de request e response
  <domínio>.service.ts      regra de negócio coesa
  *.test.ts                 testes ao lado do código
```

## Workflow

1. Leia o módulo alvo e um módulo maduro parecido do mesmo serviço.
2. Defina a fronteira da mudança: rota, controller, service, Prisma ou `src/lib`.
3. Escreva o teste que falha primeiro (skill `backend-testing`).
4. Atualize os schemas Zod antes da lógica do controller.
5. Mantenha rotas declarativas e controllers finos; regra de negócio vai para o service.
6. Escope todo dado de usuário (ver "Escopo de dados" abaixo).
7. Mudou schema Prisma? Use a skill `prisma-safe-change`.
8. Rode o teste de menor escopo útil, depois `npm run typecheck` (ou `npm run build`).

## Regras comuns a todos os serviços

- Prisma vem de `src/lib/prisma`; nunca instancie `PrismaClient` no módulo.
- Rotas usam `fastify-type-provider-zod`. Toda entrada HTTP é validada com Zod na borda.
- Rota de usuário: `addHook('onRequest', verifyJWT)`. Rota interna (`/internal/*`):
  `addHook('onRequest', verifyServiceToken)`, que valida o JWT interno Ed25519 do emissor
  (`INTERNAL_JWT_PUBLIC_KEYS`, claims `iss`/`aud`/`exp`). Quando só um emissor pode chamar, restrinja
  com `requireInternalIssuer([...])`.
- Variável de ambiente nova entra em `src/config/env.ts` (validada com Zod) e no `.env.example`.
- Nunca registre em log senha, token, JWT interno, prompt bruto de IA ou conteúdo de arquivo.
- Erro ao cliente é curto; detalhe técnico só no log.
- Endpoint novo exposto ao app precisa de rota no gateway: `docker/nginx/api-routes.conf`.
- Dado pessoal novo precisa entrar no export e no purge LGPD do serviço (skill `lgpd-privacy`).

## Escopo de dados

- Toda leitura, atualização e exclusão filtra por `userId`. Update ou delete só por `id` é bug.
- Serviços com visão familiar (core-finance, wealth) resolvem o escopo `self`/`family`/membro com
  `resolveDataScope` (`src/lib/data-scope.ts`). Itens de outro membro são somente leitura.

## Regras locais por serviço

| Serviço | Regra |
|---|---|
| auth-service | Cheque `deletedAt` antes de responder dado de usuário autenticado. Planos do usuário via `src/lib/plan-cache.ts`. |
| billing-service | Alterou plano de usuário? Publique `billing.plan_updated` via `src/lib/events.ts`. Features por plano em `src/lib/feature-keys.ts`. Rotas `internal-admin-*` exigem `requireInternalIssuer(['admin-service'])`. |
| core-finance-service | IA só via `aiAdapter.generate` (skill `ai-json-workflow`). Feature gate via `src/middlewares/check-feature.ts` antes de IA ou upload. Regras de dinheiro na skill `finance-domain-rules`. |
| wealth-service | Valores `Decimal(15,2)`. Visão familiar via `src/lib/data-scope.ts`. Endpoints internos (`ai-tools`, `institutions`) só para o emissor esperado. |
| admin-service | Usa `verifyAdminJWT` (segredo `ADMIN_JWT_SECRET`, separado do de usuário). Operação de SUPERADMIN: `requireSuperAdmin`. Toda escrita chama `logAdminAction()` (`src/lib/audit.ts`). |
| ai-service | Worker segue XREADGROUP → processa → XACK (skill `redis-streams-worker`). Cheque o cache em camadas antes de chamar IA. |
| notification-service | Endpoints internos sob `/internal` com `verifyServiceToken`. Entregas novas saem pelo `NotificationService`; controller não fala com Redis. |

## Checklist de endpoint (revisão)

- Rota registrada no arquivo de rotas do módulo, com schema Zod de request e de response.
- Hook de auth certo (`verifyJWT`, `verifyServiceToken`, `verifyAdminJWT`).
- `userId` vem de `request.user.sub`, nunca do body.
- Feature gate quando a rota acessa funcionalidade paga.
- Códigos HTTP corretos: 400 validação, 401 sem auth, 403 sem permissão, 404 inexistente, 409 conflito.
- Testes de integração com `app.inject()` cobrindo sucesso e os principais erros.
