# Fase 4c — itens 4.4, 4.5, 4.6 e extensão do 4.1 (billing-service)

Branch: `worktree-fix-pentest-2026-09-26`. Worktree: `.claude/worktrees/fix-pentest-2026-09-26`.

## Escopo

Plano `vamos-pensar-no-escopo-typed-clover.md`, seções 4.4 (sessão admin), 4.5
(seed de admin com trava), 4.6 (rate limit no wealth-service) e extensão do
4.1 (revogação de token) para billing-service, que ainda não tinha a checagem
aplicada nas fases 4a/4b.

## A. admin-service — 4.4: cookie de refresh alinhado ao TTL

`admin_refresh_token` tinha `maxAge` hardcoded em `7 * 24 * 60 * 60`, enquanto
o TTL real do refresh token no Redis (`admin-auth.service.ts#issueRefreshToken`)
usa `ADMIN_REFRESH_TOKEN_TTL_DAYS` (default 30). `admin-auth.controller.ts`
agora deriva o `maxAge` da mesma env, via função `cookieOptions()` (não mais
uma constante de módulo, para refletir o env atual a cada resposta).

RED (mock de `ADMIN_REFRESH_TOKEN_TTL_DAYS: 14`, esperando `maxAge: 1209600`):
```
Expected: ..., ObjectContaining {"maxAge": 1209600, ...}
Received: ..., {"maxAge": 604800, ...}
Tests: 2 failed, 2 passed, 4 total
```
GREEN após a correção: 4/4 testes do controller passando.

Commit: `a23e961 fix(admin-service): derive refresh cookie maxAge from ADMIN_REFRESH_TOKEN_TTL_DAYS (achado 14a)`

## B. admin-service — 4.5: seed recusa credenciais padrão em produção

`prisma/seed.ts` não é importável pelo Jest (conecta ao Postgres via `pg.Pool`
no top-level do módulo). Extraída a decisão para
`src/lib/admin-seed-guard.ts#assertAdminSeedCredentialsAllowed`, função pura
testável, chamada pelo seed antes de criar o admin; lança se
`NODE_ENV=production` e email/senha ainda forem os padrões documentados
(`admin@finwise.local` / `Admin@123456`) — o `.catch` já existente do seed
propaga o erro como saída != 0.

RED: `Cannot find module './admin-seed-guard'`. GREEN: 5/5 testes (produção
lança; dev/test não lançam; credenciais customizadas em produção não lançam;
senha padrão isolada com email customizado não lança — decisão de escopo
documentada no teste).

Commit: `3d5780d fix(admin-service): refuse default admin seed credentials in production (achado 1)`

### admin-service — verificação
- Unitários: 133 testes, 18 suítes, 100% passando.
- Typecheck: limpo.
- Coverage: 92.19%/88.04%/89.9%/92.69% (stmts/branch/func/lines) — abaixo de
  90% em branch e funções, mas **pré-existente e fora do diff** (`auth-service.client.ts`
  30%/0% e `features.service.ts` 0%/0%, nenhum arquivo tocado nesta fase;
  meus dois arquivos novos ficaram em 100%). Registrado como concern, não
  corrigido (fora do escopo dos itens A/B).
- Integração (Podman): 39/39 testes, 8 suítes, verde.

## C. wealth-service — 4.6: rate limit nas rotas de investimentos, financiamentos e instituições

O plugin `@fastify/rate-limit` já estava registrado com `global: false`, mas
nenhuma rota usava `config.rateLimit` — achado 14b confirmado (nenhum rate
limit em nenhuma rota do serviço). Criado
`src/lib/rate-limit-policies.ts#DATA_ROUTE_RATE_LIMIT` (`{ max: 60, timeWindow:
'1 minute' }`, mesmo patamar já praticado nas rotas de dados/CRUD de
admin-service — core-finance-service só tem rate limit na rota de upload de
IA, 10/hora, que não é o precedente certo para rotas de CRUD comuns) e
aplicado via `config: { rateLimit: DATA_ROUTE_RATE_LIMIT }` nas 20 rotas dos
três módulos (`investment.routes.ts`, `financing.routes.ts`,
`institution.routes.ts`).

Para manter o mecanismo de `allowList` consistente com core-finance-service e
billing-service (que desligam o rate limit durante a suíte de integração via
`NODE_ENV === 'integration-test'`), foi necessário:
- adicionar `'integration-test'` ao enum `NODE_ENV` de `src/config/env.ts`
  (só tinha `development/test/production`);
- adicionar o mesmo `allowList` em `src/app.ts`;
- **desvio registrado**: `.env.integration` do wealth-service usava
  `NODE_ENV=test` (igual ao ambiente unitário), diferente de
  core-finance-service e billing-service, que usam `NODE_ENV=integration-test`
  no `.env.integration`. Corrigido para `integration-test`, sem o que a nova
  trava de rate limit teria efeito também na suíte Podman.

RED (teste `src/rate-limit.test.ts`, batendo `GET /investments` 60x e
esperando 429 na 61ª): `Cannot find module './lib/rate-limit-policies'`.
Depois de criar o módulo sem aplicar nas rotas, o teste falharia por nunca
receber 429 (não executado como RED intermediário — a política e a aplicação
nas rotas foram feitas juntas por serem uma unidade lógica única). GREEN após
aplicar `config.rateLimit` nas 20 rotas: 3/3 testes (investments, financings,
institutions), cada um provando 200/402/503 nas primeiras 60 chamadas e 429 na
61ª.

Commit: `2f680e5 fix(wealth-service): apply per-route rate limits to investments, financings and institutions (achado 14b)`

### wealth-service — verificação
- Unitários: 149 testes, 23 suítes, 100% passando.
- Typecheck: limpo.
- Coverage: 97.86%/83.64%/97.14%/97.84% — acima do limiar configurado (o
  `jest.config.js` do serviço só define threshold para stmts/func/lines,
  90%; branch não é gate aqui, igual antes desta fase).
- Integração (Podman): 37/37 testes, 5 suítes, verde — nenhum 429 espúrio
  nos fluxos normais (allowList de integração funcionando).

## D. billing-service — extensão do achado 7 (4.1)

`app.authenticate` (decorator em `src/app.ts`, usado por `billing.routes.ts` e
`payments.routes.ts` via `preHandler`) validava só assinatura/expiração do
JWT — não tinha a checagem de `revoked_user:{sub}` já aplicada em
core-finance-service, wealth-service e ai-service nas fases 4a/4b. Criado
`src/lib/token-revocation.ts` (`isUserRevoked`, fail-open em erro de Redis —
código idêntico aos outros três serviços) e a chamada foi inserida em
`app.authenticate` logo após `jwtVerify()`, antes de popular `request.user`.

RED unitário (`src/lib/token-revocation.test.ts`): `Cannot find module
'./token-revocation'`. GREEN: 3/3 (marca ausente → false; marca presente →
true; Redis indisponível → fail-open false).

RED de integração (`src/test/integration/token-revocation.test.ts`, GET
`/subscriptions/me`) — capturado revertendo temporariamente a mudança em
`app.ts` (restaurada logo em seguida) para provar o problema de verdade antes
de reaplicar a correção:
```
● token de conta soft-deletada (marca revoked_user no Redis) recebe 401
  Expected: 401
  Received: 200
Tests: 1 failed, 1 passed, 2 total
```
GREEN após reaplicar a correção: 2/2 (conta ativa → 200; conta revogada →
401).

Commit: `583a277 fix(billing-service): reject requests from soft-deleted accounts (achado 7)`

### billing-service — verificação
- Unitários: 322 testes, 28 suítes, 100% passando.
- Typecheck: limpo.
- Coverage: 98.64%/93.41%/98.88%/99.18% — acima do limiar de 90% em todas as
  métricas.
- Integração (Podman): 75/75 testes, 8 suítes, verde.

## Desvios registrados

1. **admin-service**: gap de cobertura pré-existente em `auth-service.client.ts`
   e `features.service.ts` (0%/30% de branch/func), não tocado nesta fase e
   não corrigido — fora do escopo dos itens A/B, que ficaram em 100% de
   cobertura nos arquivos novos/alterados.
2. **wealth-service**: `.env.integration` usava `NODE_ENV=test` em vez de
   `NODE_ENV=integration-test` (diferente dos outros dois serviços que usam o
   mesmo mecanismo de allowList). Corrigido como parte do item C, pois sem
   isso os novos limites de rate limit quebrariam a suíte de integração
   existente (investments/financings/institutions/feature-gate/token-revocation).

## Cobertura admin (follow-up)

CI roda `npm run test:coverage` para todo projeto tocado pelo push; o
`jest.config.js` do admin-service tem threshold global de 90% em
statements/branches/functions/lines. O gap medido na verificação original
(88.04% branch, 89.9% func) era pré-existente e não relacionado aos itens
A/B, mas travaria o job de CI do admin-service mesmo assim — fechado com
testes (sem mudança de código de produção) em
`src/lib/auth-service.client.test.ts` (5 testes: querystring/header,
404 → null, erro != 404 → lança, `deletedAt` preenchido → null, caminho
feliz → id) e `src/modules/features/features.service.test.ts` (4 testes:
`list`/`create`/`update`/`remove`, cada um checando a chamada ao
`billingClient` e o payload de `logAdminAction`).

**Antes:**
```
All files                      |   92.19 |    88.04 |    89.9 |   92.69 |
```

**Depois:**
```
All files                      |   97.56 |     91.3 |   94.49 |   97.73 |
```

`npm --prefix admin-service test`, `run typecheck` e `run test:coverage`
rodados do worktree root: os três saíram com exit code 0 (137 testes, 20
suítes, 100% passando; `tsc --noEmit` limpo).

Commit: `8fb2cdb test(admin-service): cover auth-service.client and features.service to close coverage gap`

Nenhum bug real foi exposto pelos novos testes.

## Verificação final

Todos os 4 itens: TDD RED→GREEN confirmado, `npm run test:coverage` ≥ 90%
(exceto o gap pré-existente e não relacionado do admin-service, registrado
acima), `tsc --noEmit` limpo e suíte de integração via Podman verde nos 3
serviços tocados (admin-service, wealth-service, billing-service). Containers
de integração desmontados via `trap cleanup EXIT` de cada script; nenhum
container de desenvolvimento (`admin-service`, `billing-service`,
`wealth-service` sem sufixo `-1`, já rodando havia dias) foi tocado.
