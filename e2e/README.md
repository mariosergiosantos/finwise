# E2E funcional do FinWise

Testes de ponta a ponta contra os serviços reais: conta, LGPD, limites do FREE,
pagamento no Stripe sandbox, variações de billing, plano Família, importação
com IA e patrimônio. Tudo passa pela API do gateway `:9000`. O browser só é
usado para preencher o Checkout hospedado do Stripe.

**Alguns testes ainda levam a tag `@bug`.** Cada um aponta um bug em aberto ou
um bug corrigido que ainda não foi provado ao vivo (veja "Testes com `@bug`").
A lista original está no plano
`docs/superpowers/plans/2026-09-23-e2e-cadastro-pagamento.md`, na seção "Bugs
suspeitos".

O que o E2E encontrou e o que mudou na aplicação por causa dele está em
[`docs/e2e-impacto.md`](../docs/e2e-impacto.md).

## Pré-requisitos

O stack de dev real roda os serviços como containers Podman, não como
`npm run dev` no host: o gateway de dev (`docker/nginx/nginx.conf` +
`docker/nginx/api-routes.conf`) faz proxy para nomes de container na rede
`finwise_net` (`auth-service:3001`, `billing-service:3003`, ...), que não
resolvem para um processo rodando direto no host — o resultado seria 502 em
tudo. Suba cada serviço com `podman compose` (nunca `docker-compose`).

1. Infra: `podman compose -f docker/docker-compose.yml up -d` (Postgres, Redis,
   Mailpit em `:8025` e gateway em `:9000`).
2. Stripe CLI autenticado (`stripe login`). Em um terminal separado, deixe rodando:
   ```bash
   stripe listen --forward-to localhost:9000/webhooks/payments
   ```
   Copie o `whsec_...` impresso para o `PAYMENT_WEBHOOK_SECRET` do
   `billing-service/.env`. O valor muda a cada execução do `stripe listen` —
   depois de trocar, recrie o container do billing (passo 5) para o novo valor
   valer.
3. `billing-service/.env`:
   - `PAYMENTS_ENABLED=true`
   - `PAYMENT_PROVIDER=stripe`
   - `PAYMENT_API_KEY=sk_test_...` (nunca `sk_live_`)
   - `PAYMENT_WEBHOOK_SECRET=whsec_...` (do passo 2)
   - `PAYMENT_SUCCESS_URL` igual ao `CHECKOUT_SUCCESS_URL` do `e2e/.env`

   `billing-service/docker-compose.yml` declara esses valores em `environment:`
   (ex.: `PAYMENT_API_KEY: ${PAYMENT_API_KEY:-}`), interpolados a partir do
   `billing-service/.env` no momento em que o container sobe — não há
   `env_file:`. Editar o `.env` sozinho não é suficiente: é preciso recriar o
   container (`--force-recreate`, passo 5) para os novos valores valerem.
4. `ai-service/.env` com `GEMINI_API_KEY` válida (ou o LM Studio servindo um modelo, ver `docs/stack-runtime.md`).
5. Suba os serviços com `podman compose`. `--build` garante que a imagem reflete
   o código atual da branch. Os composes de auth-service, billing-service,
   core-finance-service, ai-service e notification-service
   aceitam duas variáveis: `E2E_NODE_ENV`, que vira `NODE_ENV` dentro do
   container, e `RATE_LIMIT_DISABLED`, que desliga o rate limit. Sem elas o
   default é `NODE_ENV=production` e `RATE_LIMIT_DISABLED=false`, que mantêm
   ligados os limites de requisição (3 cadastros por hora por IP, por exemplo).
   As duas variáveis precisam ir **juntas** — desde o achado 13 do pentest
   2026-09-26, o rate limit não desliga mais sozinho quando `NODE_ENV` vale
   `integration-test`; ele depende só de `RATE_LIMIT_DISABLED` (ver
   `docs/security/pentest-2026-09-26/A-auth-e-confianca.md`, item 4). Em
   PowerShell, um terminal por serviço:
   ```powershell
   $env:E2E_NODE_ENV='integration-test'
   $env:RATE_LIMIT_DISABLED='true'
   podman compose -f auth-service/docker-compose.yml up -d --build --force-recreate
   ```
   Repita trocando `auth-service` por `billing-service`, `core-finance-service`,
   `ai-service` e `notification-service`. Para
   `admin-service`, suba sem nenhuma das duas — o `docker-compose.yml` dele
   não aceita override de `NODE_ENV` (fixo em `production`) e o rate limit de
   login fica ligado de propósito no container de E2E: `e2e/src/lib/admin.ts`
   já contorna isso fazendo um único login por execução e reaproveitando o
   token, em vez de depender do rate limit desligado.

   Confira se o modo pegou:
   ```powershell
   podman exec auth-service printenv NODE_ENV               # deve imprimir integration-test
   podman exec auth-service printenv RATE_LIMIT_DISABLED     # deve imprimir true
   ```

   Se o `--build` falhar em `npm ci` com `EAI_AGAIN registry.npmjs.org`, é
   oscilação do DNS da máquina WSL do Podman (`nameserver 10.255.255.254`, com
   busca do Tailscale): o container anterior continua no ar e basta repetir o
   comando. Para só recriar sem rebuild, troque `--build` por `--no-build`.
6. admin-service expõe `4001:4001` no host e não passa pelo gateway. Aplique o
   seed com `podman exec admin-service npm run seed` — o script `seed` do
   `package.json` (`tsx prisma/seed.ts`) não carrega `.env` (só `npm run dev`
   faz isso, via `--env-file=.env`), então rodá-lo no host fica sem
   `DATABASE_URL`; dentro do container a variável já vem de `environment:` no
   compose.

   O container roda com `NODE_ENV=production` fixo (passo 5), e desde a
   revisão final do pentest 2026-09-26 (achado I4) o seed recusa a senha
   pública padrão (`Admin@123456`) nesse ambiente. Passe uma senha forte via
   `ADMIN_SEED_PASSWORD` e use a **mesma** senha em `ADMIN_PASSWORD` no
   `e2e/.env` do passo 7 — o `e2e/.env.example` já traz os dois valores
   combinando:
   ```powershell
   podman exec -e ADMIN_SEED_PASSWORD=<a mesma senha do e2e/.env> admin-service npm run seed
   ```
   Reexecutar o comando depois que o admin já existe é seguro (idempotente):
   o seed encontra o registro e não chega a validar a senha.
7. `cp e2e/.env.example e2e/.env` e preencha `STRIPE_SECRET_KEY` com a mesma `sk_test_`.
8. Migration da feature de patrimônio: em produção o CD roda `migrate deploy` de todos os
   serviços antes de subir qualquer container, então a ordem é automática. No compose por
   serviço (local e dev), ninguém garante isso — aplique a migration `20260925000000_add_wealth_management_feature`
   à mão antes de testar patrimônio: `npx prisma migrate deploy` dentro de
   `billing-service`, contra o banco de dev. Sem ela, todo usuário PRO/FAMILY
   recebe 402 nas rotas de patrimônio (investimentos, financiamentos,
   dashboard).
9. O container do gateway de dev monta `docker/nginx` a partir do checkout
   principal, não deste worktree. Uma mudança em `api-routes.conf` ou
   `nginx.conf` feita aqui só passa a valer depois do merge para `main`
   (e de recriar o container do gateway).

## Rodando

```bash
cd e2e
npm install
npx playwright install chromium   # só na primeira vez
npm test                          # tudo
npx playwright test familia       # uma jornada
npm run test:headed               # ver o Checkout do Stripe
npm run report                    # relatório HTML com trace das falhas
```

### Sem Stripe

Com `PAYMENTS_ENABLED=false` no billing, dá para rodar as jornadas que não passam
pelo checkout. `E2E_SEM_PAGAMENTO=1` faz a checagem prévia aceitar o pagamento
desligado:

```powershell
$env:E2E_SEM_PAGAMENTO='1'
npx playwright test conta lgpd limites-free importacao-ia patrimonio familia
npx playwright test billing-variacoes -g "trial de 7 dias"
```

Com `E2E_SEM_PAGAMENTO=1`, a jornada `familia` assina o plano Família pela troca
direta de plano (`PUT /subscriptions/me/plan`) em vez do Checkout. `pagamento` e
os demais testes de `billing-variacoes` precisam do Stripe.

A troca direta (modo demonstração) depende de `ALLOW_DEMO_PLAN_CHANGE` no
billing. O `billing-service/docker-compose.yml` já a liga
(`${ALLOW_DEMO_PLAN_CHANGE:-true}`), mesmo com `NODE_ENV=production`. Sem ela, o
billing responde 403 a plano pago e a jornada `familia` falha; confira com
`podman exec billing-service printenv ALLOW_DEMO_PLAN_CHANGE` ou em
`GET /billing/config` (`demoPlanChange: true`). O `docker/docker-compose.prod.yml`
fixa `false`: em produção, sem pagamentos, só há o teste grátis.

## Testes com `@bug`

Cada teste abaixo tem a tag `@bug` e uma annotation `{ type: 'bug', description }`.

**Corrigidos no código, aguardando prova ao vivo com Stripe (Fase 6).** Esses
testes precisam de `PAYMENTS_ENABLED=true` e do `stripe listen`, então não rodam
com `E2E_SEM_PAGAMENTO=1`. A correção está na `main` desde 2026-09-26, coberta
por testes unitários e de integração do billing. Quando passarem ao vivo, perdem
a tag.

| Teste | Bug |
|---|---|
| pagamento: jornada principal | 1 — invoice.paid ignorado no Stripe real |
| billing-variacoes: cobrança recorrente recusada | 1 e 3 — invoice.payment_failed ignorado; `GET /subscriptions/me` quebrava com PAST_DUE |
| billing-variacoes: voltar para FREE | 4 — downgrade não cancelava no Stripe |

**Em aberto.**

| Teste | Bug | Onde falha hoje |
|---|---|---|
| lgpd: exportação inclui dados financeiros | 8 — exportação só com dados do auth (Fase 5) | `toContain('Conta LGPD E2E')` |

Se um desses falhar em outro ponto (ex.: 500, timeout, IA fora do ar), não é o
bug — investigue. Para rodar só o que precisa estar verde:

```bash
npx playwright test --grep-invert @bug
```

Os bugs 2, 5, 6, 7 e 10 foram corrigidos e provados ao vivo em 2026-09-26: os
testes deles perderam a tag e hoje são testes normais. Os bugs 9 (consentimento
de IA no upload e nos insights) e 11 (IA devolvendo `type` inválido) também
foram corrigidos; estão cobertos pelos testes de integração do core-finance e
do ai-service. O histórico completo está em
[`docs/e2e-impacto.md`](../docs/e2e-impacto.md).

**Gemini no plano gratuito:** a cota é de 15 requisições por minuto. Rodadas
seguidas das jornadas com IA estouram a cota e `POST /ai-insights/generate`
responde 500 (sem LM Studio local não há fallback). Espere um minuto entre
rodadas ou use `--workers=1`.

## Troubleshooting

- **429 em qualquer rota:** o serviço não subiu com `E2E_NODE_ENV=integration-test`
  **e** `RATE_LIMIT_DISABLED=true` (as duas variáveis, desde o achado 13 do
  pentest 2026-09-26 — `NODE_ENV=integration-test` sozinho não desliga mais o
  rate limit). Com o admin-service, são mais de 5 execuções em 10 minutos.
  Aguarde.
- **Plano não vira PRO (timeout em `esperarPlano`):** o `stripe listen` parou, ou
  o `PAYMENT_WEBHOOK_SECRET` do billing é de uma execução anterior.
- **`paymentsEnabled: false` no primeiro passo do pagamento:** revise o passo 3.
- **E-mail não chega:** o `notification-service` está fora do ar, ou
  `MAILPIT_API_URL` não aponta para `:8025`. A porta 8026 é só da integração
  isolada do notification-service.
- **`categoryId` nulo na importação:** a IA não respondeu. Verifique o ai-service
  e a chave do Gemini.
- **Seletor do Checkout não encontrado:** a página é da Stripe. Rode com
  `--headed`, abra o trace e ajuste `src/lib/stripe-checkout.ts`.
- **"STRIPE_SECRET_KEY precisa ser uma chave de TESTE":** proteção intencional.
  Só `sk_test_` é aceita.
