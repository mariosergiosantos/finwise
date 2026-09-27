# Fase 1 — Correcao de IDOR de categoria + paginacao (core-finance-service)

Pentest de referencia: `docs/security/pentest-2026-09-26/RELATORIO.md` (achados 5, 9, 10),
`docs/security/pentest-2026-09-26/B-idor-e-injecao.md` (itens 1, 2, 3, 6).

## Task 1.1 — `assertCategoryOwnedBy` (fecha bug 12 + goals + parentId)

### Arquivo novo
`core-finance-service/src/lib/category-ownership.ts` — mirror de `account-ownership.ts`:
dedupe ids nao-nulos, `prisma.category.count({ where: { id: { in }, OR: [{ isSystem: true }, { userId }] } })`,
lanca `Error('Categoria informada não encontrada.')` com `statusCode: 400` se a contagem nao bater.

### Pontos de chamada
- `budget.service.ts` → `upsert()`, antes de qualquer leitura/gravacao.
- `goal.service.ts` → `create()` e `update()`, ao lado do `assertAccountsOwnedBy` ja existente.
- `category.service.ts` → `create()` (escopo pedido) e `update()` (adicionado por consistencia —
  ver Desvios abaixo), validando `parentId`.

### RED (unitario, antes da implementacao)
```
FAIL src/lib/category-ownership.test.ts
  Cannot find module './category-ownership' or its corresponding type declarations.
```

### RED (apos religar os services, antes de ajustar os mocks dos testes existentes)
```
FAIL src/modules/budgets/budget.service.test.ts
FAIL src/modules/goals/goal.service.test.ts
  TypeError: Cannot read properties of undefined (reading 'count')
    at assertCategoryOwnedBy (src/lib/category-ownership.ts:19:39)
FAIL src/modules/categories/category.service.test.ts
  TypeError: prisma.category.count is not a function
FAIL src/modules/budgets/budget.service.family.test.ts
  TypeError: Cannot read properties of undefined (reading 'count')
```
(mocks de prisma nesses arquivos nao tinham `category.count` / `assertCategoryOwnedBy` — corrigidos
para o padrao usado em `assertAccountsOwnedBy`.)

### GREEN (unitario)
```
PASS src/lib/category-ownership.test.ts        (3 testes)
PASS src/modules/budgets/budget.service.test.ts        (+2 novos: rejeita 400 / aceita sistema+proprio)
PASS src/modules/goals/goal.service.test.ts            (+4 novos: create/update valida e propaga 400)
PASS src/modules/categories/category.service.test.ts   (+3 novos: create/update valida parentId)
PASS src/modules/budgets/budget.service.family.test.ts
```

### RED → GREEN (integracao, via Podman + WireMock)
Novos testes cross-user (usuario B com `categoryId`/`parentId` de A):
- `budgets.test.ts`: "rejeita upsert com categoria privada de outro usuario (IDOR)" → 400,
  `budget.count === 0` para o intruso; "aceita upsert com categoria de sistema ou propria" → 200.
- `goals.test.ts`: "rejeita create com categoria privada" → 400; "rejeita update com categoria
  privada" → 400 (categoryId permanece null); "aceita create/update com sistema/propria" → 201/200.
- `categories.test.ts`: "rejeita criacao com parentId de categoria privada" → 400,
  `category.count === 0` para o intruso; "aceita parentId de sistema ou propria" → 201/201.

```
PASS src/test/integration/goals.test.ts
PASS src/test/integration/budgets.test.ts
PASS src/test/integration/categories.test.ts
Test Suites: 9 passed, 9 total   Tests: 95 passed, 95 total   (suite integracao completa)
```

## Task 1.2 — Paginacao (achado 10)

`core-finance-service/src/lib/schemas.ts`:
```ts
page:  z.coerce.number().int().min(1).default(1)
limit: z.coerce.number().int().min(1).max(100).default(20)
```
Unico consumidor de `paginationSchema` fora do proprio arquivo: `transaction.schema.ts`
(`listTransactionsSchema = paginationSchema.extend(...)`), usado via `.parse()` manual no
controller (erro Zod ja cai no handler global como 400).

### RED (unitario, `src/lib/schemas.test.ts`, novo arquivo)
```
✕ rejeita limit acima do teto (999999999)
✕ rejeita limit negativo
✕ rejeita page 0
✕ rejeita page negativo
✕ rejeita page/limit nao inteiros
Tests: 5 failed, 2 passed, 7 total
```

### GREEN (unitario)
```
PASS src/lib/schemas.test.ts   (7 testes)
```

### RED → GREEN (integracao, `transactions.test.ts`)
Casos do achado: `limit=999999999`, `limit=-1`, `page=0`, `page=-1` → 400 (antes: 200/500);
`page=1&limit=100` → 200.
```
PASS src/test/integration/transactions.test.ts   (23 testes, incl. os 5 novos)
```

## Verificacao final

```
npm --prefix core-finance-service test                → 42 suites, 379 testes, 0 falhas
npm --prefix core-finance-service run typecheck        → sem erros
npm --prefix core-finance-service run test:coverage    → All files: 98.86% stmts / 92.7% branch / 97.96% funcs / 99.69% lines
bash scripts/test-integration-podman.sh                → 9 suites, 95 testes, 0 falhas (Podman efemero, nao toca stack dev)
```

## Commits

- `7f36c77` — `fix(core-finance): closes category IDOR in budgets, goals and category tree (achados 5, 9, 12)`
- `98fad2a` — `fix(core-finance): bound pagination page/limit against DoS and 500s (achado 10)`

## Desvios do plano

1. **`category.service.ts` `update()` tambem validado.** O plano pedia apenas `create()`, mas
   `update()` grava `parentId` do body com o mesmo padrao vulneravel (`PUT /categories/:id`
   aceitaria `parentId` de outro usuario). Custo de uma linha, mesma funcao reaproveitada —
   adicionado para fechar a mesma classe de bug por completo. Testes correspondentes incluidos
   (unitario + nao ha teste de integracao dedicado para update+parentId, mas a cobertura de
   linha em `category.service.ts` confirma o caminho exercitado pelo teste unitario).
2. **Ambiente sem `node_modules`/Prisma Client gerado no worktree** — precisou de `npm ci` e
   `npx prisma generate` (com `DATABASE_URL` dummy) antes de qualquer teste rodar; nao e uma
   mudanca de codigo, apenas setup local do worktree.
3. Resposta do `budget.upsert` mantida como estava (`category: { id, name }`) — confirmado que,
   com a posse sempre garantida agora (sistema ou proprio usuario), nao ha mais vazamento de
   metadado de outro tenant; nenhum campo usado pelo frontend foi removido.
