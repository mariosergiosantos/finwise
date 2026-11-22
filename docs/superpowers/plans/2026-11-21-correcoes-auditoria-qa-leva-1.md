# Correções da auditoria de QA — leva 1

Origem: `docs/superpowers/qa-audit-2026-11-21.md` (IDs abaixo). Base: `main` @ 2f6c60d.
Quatro temas, uma branch e um PR por tema, commits separados por achado. Todos com TDD (teste que
reproduz o bug primeiro). Migrations, se houver, só aditivas.

## Tema A — Segurança de sessão · branch `fix/seguranca-sessao`
- **ADM-01**: `admin-service/src/middlewares/verify-admin-jwt.ts` rejeita token com `type === 'refresh'`
  (401). Refresh passa a ter `aud`/claim distinto; o access continua sem `type` ou com `type:'access'`.
- **ADM-02**: `admins.service.ts` `updateAdmin` (isActive=false ou role mudou) e `resetPassword` chamam
  `revokeAllAdminSessions(id)`. O middleware revalida `isActive` e `role` (cache Redis curto ou banco)
  para o role do token não valer depois de rebaixar. Regra "último SUPERADMIN ativo" no service (409).
  A marca `admin_revoked_before` dura o TTL do refresh, não só o do access.
- **AUTH-01**: `auth-service` `changePassword` revoga os outros refresh tokens (mantém a sessão atual
  ou reemite; documentar a escolha).
- **AUTH-05**: `refreshTokens` com `updateMany({ where: { id, revoked: false } })` e só segue se
  `count === 1`; reuso de token revogado revoga todos os do usuário. `finwise-hub/src/lib/api.ts`
  `api.upload` usa a mesma fila de refresh (`isRefreshing`/`refreshQueue`).

## Tema B — PUT parcial e validações · branch `fix/put-parcial-e-validacoes`
- **TX-01**: schemas de update sem `.default()` herdado do create (Zod 4 mantém default dentro de
  `.partial()`): `accounts/account.schema.ts` (`type`), `transactions/transaction.schema.ts`
  (`status`), `goals/goal.schema.ts` (`type`), `financings/financing.schema.ts`
  (`installments_paid`, `status`), `investments/investment.schema.ts` (`type`, `status`).
  Teste: `updateXSchema.parse({ name: 'x' })` não traz os campos; PUT só com nome preserva tipo/status.
  Procurar outros `.partial()` sobre schemas com default no core e nos outros serviços.
- **TX-02**: `transactionSchema`/`updateTransactionSchema`: `amount` positivo e ≤ 9.999.999.999,99;
  `transactionDate` `YYYY-MM-DD` com data de calendário válida (31/02 → 400). Vale também para
  `bulk`/`importDuplicates` se aceitam valor livre.
- **WEA-06**: financiamento: `installments_paid ≤ installments_total` e
  `outstanding_amount ≤ total_amount` (create e update, considerando o registro existente no update).
- **PLAN-05**: meta: `targetDate ≥ startDate`.
- **ADM-08**: promoção (admin-service e billing internal-admin): `PERCENTAGE` ≤ 100 e
  `expiresAt > startsAt`.

## Tema C — Cotas e limites do plano · branch `fix/cotas-e-limites-plano`
- **BIL-01**: `billing.service.ts` `updateCurrentPlan`: com `NODE_ENV=production` e
  `PAYMENTS_ENABLED=false`, plano pago devolve 402 `checkoutRequired` (mesma resposta de hoje com
  billing real). Dev segue livre. Trial não muda. Conferir o front (PlanTab) com essa resposta.
- **BIL-04**: `transaction.service.ts` `update`: se a transação passa a contar num mês (troca de mês
  da `transactionDate`, ou `excludedFromTotals` de true para false / ajuste virando lançamento),
  conferir a cota do mês de destino e devolver o mesmo 402 do create. Ajuste de saldo
  (`exclusionReason: balance_adjustment`) não pode ser editado para virar lançamento comum.
- **BIL-05**: `unarchive` de conta e de meta confere `accounts_active`/`goals_active`; meta
  `completed` não é desarquivada como ativa. Orçamento: o limite conta os orçamentos vigentes no mês
  pedido e nos meses seguintes até o atual.
- **IMP-06**: `detachLocalData` não pode jogar o histórico do banco na cota: marcar a origem
  (ex. manter `externalId` e excluir do contador em `lib/plan-usage.ts`, ou outro valor de `source`
  com migration aditiva se preciso).

## Tema D — Importação · branch `fix/importacao-parser-e-deteccao`
- **IMP-01**: `invoice.parser.service.ts` normaliza cabeçalho sem acento e lê layout com duas colunas
  (Débito/Crédito): débito = despesa, crédito = receita.
- **IMP-02**: `transaction.service.ts` `bulk` roda a detecção de transferências depois de gravar
  (mesmo `runDetection` do `processUpload`), sem derrubar a importação se a detecção falhar.
- **IMP-03**: orientação do sinal pelo tipo da conta (corrente/poupança: negativo = despesa;
  cartão: positivo = despesa), passando o tipo de `/invoices/parse` ao parser; reusar a ideia de
  `pickOrientation` da conciliação.
- **IMP-04**: data `dd/mm` sem ano usa o mês/ano de referência; nunca gera data futura.
- **IMP-05**: `1.500` (milhar sem centavos) = 1500.

## Resultado (2026-11-22)

Os quatro temas foram para a main pelos PRs #131 (A), #132 (B), #133 (C) e #134 (D), merge final
`fb19c88`. Diferenças em relação ao plano acima, decididas na implementação ou na revisão:

- **BIL-01:** a resposta é 403 `{ paidPlanUnavailable: true }`, não 402 `checkoutRequired`. Não há
  checkout para onde mandar. O controle é a flag `ALLOW_DEMO_PLAN_CHANGE`: padrão true fora de
  produção e false com `NODE_ENV=production`; o `docker-compose.prod.yml` fixa `'false'`.
  `/billing/config` expõe `demoPlanChange` para a PlanTab.
- **WEA-06:** ficou só `installments_paid ≤ installments_total`. A regra
  `outstanding_amount ≤ total_amount` saiu, porque juros e encargos deixam o saldo devedor legítimo
  acima do valor financiado.
- **AUTH-01:** a sessão atual é reemitida (cookie novo), e todas as outras são revogadas.
- **AUTH-05:** além do claim atômico, há uma janela de 3s no Redis (`rt_grace:{hash}`) que devolve
  o mesmo sucessor a refreshes simultâneos legítimos. Fora dela, o reuso revoga todas as sessões.
  Migration aditiva `20261121120000_add_refresh_token_replaced_by`.
- **ADM-02:** a regra do último SUPERADMIN é serializada com `pg_advisory_xact_lock`.
- **IMP-06:** o contador da cota ignora linhas com `externalId`. O detach só solta as linhas com
  `source: 'open_finance'`.
- **IMP-02:** a detecção roda só sobre as linhas recém-gravadas do lote (`createManyAndReturn`).

Verificação: sondas ao vivo repetidas no stack reconstruído (ver o status no relatório) e
integração dos 6 backends verde na main (auth 69, billing 88, core 236, admin 43, ai 31,
notification 13).

## Verificação (cada tema)
- Testes do serviço afetado verdes e cobertura ≥ 90% mantida; `node .claude/scripts/check-affected.mjs`.
- Revisão `code-reviewer` (+ `security-reviewer` no tema A) sobre o diff da branch.
- Recriar os containers dos serviços tocados e repetir ao vivo a sonda do relatório que provava o bug.
