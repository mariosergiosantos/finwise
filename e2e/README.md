# E2E funcional do FinWise

Testes de ponta a ponta contra os serviços reais: conta, LGPD, limites do FREE,
pagamento no Stripe sandbox, variações de billing, plano Família, importação
com IA e patrimônio. Tudo passa pela API do gateway `:9000`. O browser só é
usado para preencher o Checkout hospedado do Stripe.

**Alguns testes nascem vermelhos de propósito.** Cada um aponta um bug
suspeito. A lista está no plano
`docs/superpowers/plans/2026-09-23-e2e-cadastro-pagamento.md`, na seção "Bugs
suspeitos".

## Pré-requisitos

1. Infra: `podman compose -f docker/docker-compose.yml up -d` (Postgres, Redis,
   Mailpit em `:8025` e gateway em `:9000`).
2. Stripe CLI autenticado (`stripe login`). Em um terminal separado, deixe rodando:
   ```bash
   stripe listen --forward-to localhost:9000/webhooks/payments
   ```
   Copie o `whsec_...` impresso para o `PAYMENT_WEBHOOK_SECRET` do billing-service.
   O valor muda a cada execução do `stripe listen`.
3. `billing-service/.env`:
   - `PAYMENTS_ENABLED=true`
   - `PAYMENT_PROVIDER=stripe`
   - `PAYMENT_API_KEY=sk_test_...` (nunca `sk_live_`)
   - `PAYMENT_WEBHOOK_SECRET=whsec_...` (do passo 2)
   - `PAYMENT_SUCCESS_URL` igual ao `CHECKOUT_SUCCESS_URL` do `e2e/.env`
4. `ai-service/.env` com `GEMINI_API_KEY` válida (ou Ollama rodando).
5. Suba os serviços. Os que aceitam o valor sobem com `NODE_ENV=integration-test`,
   o único modo que desliga os limites de requisição (3 cadastros por hora por IP,
   por exemplo). Em PowerShell, um terminal por serviço:
   ```powershell
   $env:NODE_ENV='integration-test'; npm run dev   # auth, billing, core-finance, ai, notification
   npm run dev                                      # wealth-service (sem limites) e admin-service
   ```
   A variável do shell tem precedência sobre o `.env` (`--env-file` não sobrescreve).
6. admin-service em `:4001` com o seed aplicado (`npm run seed`). Ele não passa
   pelo gateway. O AGENTS.md da raiz cita 3004, mas essa é a porta de produção.
7. `cp e2e/.env.example e2e/.env` e preencha `STRIPE_SECRET_KEY` com a mesma `sk_test_`.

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

## Troubleshooting

- **429 em qualquer rota:** o serviço não está com `NODE_ENV=integration-test`.
  Com o admin-service, são mais de 5 execuções em 10 minutos. Aguarde.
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
