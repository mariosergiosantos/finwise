# Catálogo de Jornadas de Integração — wealth-service

- **Data:** 2026-05-29
- **Harness:** replicado de `auth-service`/`core-finance-service` (Podman + Postgres real). É o mais simples da família: **sem Redis, sem WireMock, sem vizinhos HTTP** (o `src` não tem nenhum cliente outbound — a única dependência externa é o Postgres).
- **Execução:** `npm run test:integration` (sobe/derruba Podman) ou `npm run test:integration:ci` (container já de pé).
- **Vizinhos stubados:** nenhum. O serviço não faz chamadas a outros microsserviços.
- **Autenticação:**
  - Todas as rotas de domínio (`/investments`, `/financings`, `/institutions`) exigem JWT Bearer assinado com `JWT_SECRET` (`app.jwt.sign({ sub: userId })`; o `verifyJWT` lê `decoded.id || decoded.sub` e os controllers usam `request.user.sub`). Não há rotas internas com `x-service-token` registradas no `app.ts`.
- **Portas:** Postgres 5433. DB `wealth_integration`. `NODE_ENV=test` (o `env.ts` só aceita `development|test|production`). Execução sequencial (mesma porta dos vizinhos).

## Resumo

**Jornadas catalogadas: 13 | Automatizadas: 11 | Cobertura: 85% (meta ≥60% ✅)**

Distribuídas em 3 suites (25 casos de teste no total):
`investments.test.ts`, `financings.test.ts`, `institutions.test.ts`.

## Catálogo

| # | Jornada | Status | Suite |
|---|---|---|---|
| 1 | Investimentos: CRUD completo (criar → buscar → listar → atualizar → excluir) com persistência verificada no banco | ✅ | investments |
| 2 | Investimentos: defaults aplicados (`type=fixed_income`, `current_value=amount` quando omitidos) | ✅ | investments |
| 3 | Investimentos: validação Zod (amount negativo → 400) | ✅ | investments |
| 4 | Investimentos: isolamento por usuário (404 cross-user em GET/PUT/DELETE) + 404 para id inexistente | ✅ | investments |
| 5 | Investimentos: filtros de listagem (`type`, `status`) | ✅ | investments |
| 6 | Investimentos: `/summary` agrega apenas ativos (totalInvested/CurrentValue/Returns/%, byType, byInstitution) | ✅ | investments |
| 7 | Financiamentos: CRUD completo com persistência verificada | ✅ | financings |
| 8 | Financiamentos: validação Zod (total_amount ausente → 400) | ✅ | financings |
| 9 | Financiamentos: pagar parcela (`POST /:id/pay`) reduz saldo e incrementa parcelas; quitação → `paid_off`; pagar quitado → 404; cross-user → 404 | ✅ | financings |
| 10 | Financiamentos: filtro por status + `/summary` (totalDebt/Paid/MonthlyPayment/InstallmentsRemaining, byType) | ✅ | financings |
| 11 | Instituições: CRUD completo + 409 duplicada + 400 sigla inválida + 404 cross-user | ✅ | institutions |
| 12 | Produtos de instituição: adicionar/atualizar/remover + 404 instituição inexistente + 400 type inválido + cascata no DELETE da instituição | ✅ | institutions |
| 13 | Auth negativa: 401 sem token e 401 com token inválido (investments/financings/institutions) | ✅ | investments + financings + institutions |

> Cada "jornada" agrega vários casos relacionados (caminho feliz + negativos). Total de 25 casos `it()`.

## Jornadas não automatizadas (fora do escopo deste lote)

| Jornada | Motivo |
|---|---|
| Atualização de produto/instituição com conflito de unicidade no PUT (P2002 → 409) | O caminho de criação duplicada (409) já está coberto; o ramo de update por unicidade é exercido pelos unit tests do controller. |
| Health check `GET /health` | Endpoint utilitário sem auth nem banco; coberto por `app.health.test.ts` (unit). |

## Notas de implementação

- `jest.integration.config.js` usa `isolatedModules: true` (transpile-only) seguindo core-finance/billing: importar o `app` inteiro evita falhar em divergências de tipo pré-existentes não exercidas pela suíte unitária. Zera também `setupFiles`/`setupFilesAfterEnv` (o script injeta as env vars reais via shell em vez do `jest.setup.ts`). Acrescenta `ignoreDeprecations: '6.0'` ao tsconfig inline porque o TypeScript 6 instalado rejeita `moduleResolution: 'node'` (TS5107) sem ele.
- `jest.config.js` (unitário) ganhou `testPathIgnorePatterns` para `src/test/integration/` — `npm test` continua verde e NÃO coleta os testes de integração.
- **Nenhuma mudança de produção foi necessária.** Diferente do core-finance, o rate-limit do wealth é `global: false` e nenhuma rota declara config de rate-limit própria, então não há `allowList` a ajustar no `app.ts`.
- `resetIntegrationDatabase` limpa em ordem FK-safe: `institutionProduct → institution → investment → financing`. Não há Redis para flush.
- O harness não tem helper de WireMock — `helpers/` contém apenas `runtime.ts` e `auth.ts` (`makeUser` forja o JWT).
