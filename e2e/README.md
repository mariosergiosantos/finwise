# E2E funcional do FinWise

Testes de ponta a ponta contra os serviços reais: conta, LGPD, limites do FREE,
pagamento no Stripe sandbox, variações de billing, plano Família, importação
com IA e patrimônio. Tudo passa pela API do gateway `:9000`. O browser só é
usado para preencher o Checkout hospedado do Stripe.

**Alguns testes nascem vermelhos de propósito.** Cada um aponta um bug
suspeito. A lista está no plano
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
4. `ai-service/.env` com `GEMINI_API_KEY` válida (ou Ollama rodando).
5. Suba os serviços com `podman compose`. `--build` garante que a imagem reflete
   o código atual da branch. Os composes de auth-service, billing-service,
   core-finance-service, ai-service e notification-service aceitam a variável
   `E2E_NODE_ENV`, que vira `NODE_ENV` dentro do container — sem ela o default é
   `production`, que mantém ligados os limites de requisição (3 cadastros por
   hora por IP, por exemplo). Em PowerShell, um terminal por serviço:
   ```powershell
   $env:E2E_NODE_ENV='integration-test'
   podman compose -f auth-service/docker-compose.yml up -d --build --force-recreate
   ```
   Repita trocando `auth-service` por `billing-service`, `core-finance-service`,
   `ai-service` e `notification-service`. Para `wealth-service` e
   `admin-service`, suba com o mesmo comando **sem** `E2E_NODE_ENV` —
   `wealth-service` não aceita esse valor e não tem limites de requisição;
   `admin-service` só aceita `NODE_ENV=test`, que também desliga o Redis.

   Confira se o modo pegou:
   ```powershell
   podman exec auth-service printenv NODE_ENV   # deve imprimir integration-test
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
7. `cp e2e/.env.example e2e/.env` e preencha `STRIPE_SECRET_KEY` com a mesma `sk_test_`.
8. Migration do wealth: em produção o CD roda `migrate deploy` de todos os
   serviços antes de subir qualquer container, então a ordem
   billing-antes-de-wealth é automática. No compose por serviço (local e dev),
   ninguém garante isso — aplique a migration `20260925000000_add_wealth_management_feature`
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

## Testes que nascem vermelhos

Cada teste abaixo tem a tag `@bug` e uma annotation `{ type: 'bug', description }`
apontando o bug suspeito.

| Teste | Bug | Onde falha hoje |
|---|---|---|
| pagamento: jornada principal | 1 — invoice.paid ignorado no Stripe real | passo "fatura paga e e-mail..." (soft): fatura não vira PAID / e-mail não chega |
| billing-variacoes: trial direto | 2 — cadastro não cria assinatura no billing | `POST /subscriptions/trial` responde 409 "Assinatura não encontrada." |
| billing-variacoes: cobrança recorrente recusada | 1 e 3 | poll do e-mail de falha (bug 1); o 500 em `GET /subscriptions/me` com PAST_DUE (bug 3) só aparece depois do bug 1 corrigido |
| billing-variacoes: voltar para FREE | 4 — downgrade não cancela no Stripe | poll da assinatura no Stripe |
| importacao-ia: upload direto | 5 — upload grava tudo como receita | `expect(tipos).toEqual(['expense','expense'])` recebe income |
| importacao-ia: insights sem renovar token | 7 — plano lido do JWT | `POST /ai-insights/generate` responde 402 |
| patrimonio: FREE não acessa | 6 — wealth sem gate de plano | soft `toBe(402)` recebe 201/200 |
| lgpd: exportação inclui dados financeiros | 8 — exportação só com dados do auth | `toContain('Conta LGPD E2E')` |
| familia: trial do plano Família | 10 — trial só existe para o PRO | `effectivePlanType` vem `PRO` em vez de `FAMILY` |

Se um desses falhar em outro ponto (ex.: 500, timeout, IA fora do ar), não é o
bug — investigue. Para rodar só o que precisa estar verde:

```bash
npx playwright test --grep-invert @bug
```

Bug 9 (sem teste ainda): `/transactions/upload` e `/ai-insights/generate`
mandam dados para a IA sem checar o consentimento `aiProcessing` (só
`/invoices/parse` checa).

Bug 11 (intermitente, derruba "insights de IA"): quando o Gemini devolve um
insight com `type` fora de `saving|alert|tip`, a validação rejeita a resposta
inteira e `POST /ai-insights/generate` responde 500. O serviço deveria descartar
ou normalizar o item inválido. Visto na primeira rodada ao vivo (2026-09-24).

## Troubleshooting

- **429 em qualquer rota:** o serviço não subiu com `E2E_NODE_ENV=integration-test`
  (o compose usa essa variável para definir o `NODE_ENV` do container). Com o
  admin-service, são mais de 5 execuções em 10 minutos. Aguarde.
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
