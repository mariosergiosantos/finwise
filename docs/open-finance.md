# Open Finance (Pluggy)

Conecta contas, cartões, investimentos e empréstimos pelo Open Finance, via Pluggy. A
funcionalidade fica atrás de `OPEN_FINANCE_ENABLED`: sem a flag as rotas não são registradas, o
worker não sobe e o front não mostra nada. **Decisão de produto (2026-11-15): vai estar habilitada em
produção.** Os textos públicos (landing e `/funcionalidades/open-finance`) já falam dela como
disponível; o padrão do `docker-compose.prod.yml` (`true`) acompanha isso. O checklist abaixo continua
valendo como pré-requisito antes de ligar no host (credenciais Pluggy, contrato, `PAYMENTS_ENABLED`).

## Como funciona

```text
finwise-hub ── POST /open-finance/connect-token ──> core ──> Pluggy
     └─ widget (pluggy-connect-sdk, iframe connect.pluggy.ai) ──> Pluggy
Pluggy ── webhook ──> gateway ──> core: valida segredo, grava inbox, responde 200
                                    └─ worker lê a API e grava no core
                                          └─ posições (investimentos e financiamentos) gravadas no core
```

- O código vive em `core-finance-service/src/modules/open-finance/`. O core é dono da conexão.
- O webhook é só um sinal: os dados são sempre relidos da API.
- O inbox (`open_finance_webhook_events`) é consumido por `src/workers/open-finance-sync.worker.ts`
  com `FOR UPDATE SKIP LOCKED`. Falha reagenda com espera crescente e desiste após 10 tentativas,
  mantendo o registro com status `failed`.
- Ao subir e depois a cada hora, a reconciliação relê itens sem sincronização há mais de 50
  minutos e reavalia o direito ao plano, porque o fim do trial não gera evento. Ela só lê o que a
  Pluggy já coletou, sem consultar o banco.
- Conexões pelo conector MeuPluggy (200) são itens proxy: a origem atualiza no Meu Pluggy a cada
  24h e a Pluggy não aceita `PATCH /items/{id}` nelas. O botão "Atualizar" só relê.

### Atualizar agora (botão por conexão)

```text
POST /open-finance/connections/:id/sync ──> core: cooldown, PATCH /items/{id} na Pluggy,
                                             grava `item/sync-requested` no inbox (+30s) ──> 202
worker: item ainda UPDATING/LOGIN_IN_PROGRESS? falha e o backoff reagenda : relê o item (syncItem)
```

- Ler a API da Pluggy só traz o que ela já coletou; quem busca dado novo no banco é o
  `PATCH /items/{id}`, que é assíncrono. A Pluggy atualiza sozinha uma vez por dia.
- Funciona sem webhook: o evento sintético garante a releitura. Se o `item/updated` chegar
  antes, o evento vira no-op (`lastSyncedAt >= syncRequestedAt`).
- **Cooldown de 1 hora por conexão** (`syncRequestedAt`, 429 com `Retry-After`). O Open Finance
  limita coletas por mês por CPF e instituição (ex.: 240 de transações recentes; empréstimos e
  faturas 1 por dia), e a Pluggy proíbe atualização em lote: o pedido é sempre ação da pessoa.
- Só `active` e `error`. Em `needs_reconnect`/`paused`/`connecting` a resposta é 409 e a tela
  oferece "Reconectar", que passa pelo widget.
- A Pluggy pode recusar a coleta (409 `CLIENT_IS_UPDATING_BEFORE_ALLOWED_FREQUENCY`, ou 400): a
  resposta é 202 com `bankRefresh: "unavailable"` e só o que a Pluggy já tinha é relido.
- `GET /connections` expõe `syncing`; o front consulta a cada 10s enquanto for `true` e, ao
  terminar, invalida contas, transações, resumos e analytics.

## Regras que não podem quebrar

- **Reconectar reutiliza o item.** Criar outro consome a cota mensal do Open Finance por CPF e
  instituição, e reconexões repetidas deixam o usuário sem atualização até o mês seguinte.
- **A janela de releitura por data não basta.** No sync incremental o core busca os últimos 7 dias
  (`dateFrom`), o que a Pluggy criou desde então mesmo com data antiga (`createdAtFrom`) e, pelo id,
  as pendentes que ficaram para trás. Sem isso elas dependeriam do webhook `transactions/updated`.
- **Fatura fechada não fica pendente.** Linha com fatura do banco (`billId`) ou com `billingMonth`
  anterior ao da fatura aberta vira `confirmed`, mesmo que o banco ainda diga `PENDING` (a Pluggy só
  vira `POSTED` no vencimento). Lançamento manual ou importado não é alterado.
- **O `id` da transação não é estável.** O casamento usa `externalId`, `externalProviderId` e
  `fingerprint`, nessa ordem. O tombstone preserva a categoria quando a linha volta com outro id.
- **Sinal do valor não diz nada.** Receita e despesa vêm de `type`.
- **Sincronização nunca sobrescreve o usuário:** `categoryLockedAt` protege a categoria, e
  `excludedFromTotals` só é definido na criação.
- **Ordem de categorização:** regra aprendida do usuário (só Pro/Família) → categoria do banco
  (`pluggy-category-map.ts`, origem `provider`) → IA (`ai_categorization`, origem `ai`, com a
  confiança). Até 200 transações por rodada; o que sobrar (limite, IA fora do ar) é retomado a
  cada 10 minutos por `categorization-maintenance.worker.ts`, por 7 dias. Sugestão da IA com
  confiança < 0,7 entra na fila "A revisar" da tela de transações.
- **Dados de terceiros não são persistidos:** `paymentData`, `taxNumber`, `owner` e número completo.
- **Dinheiro entre contas próprias fica fora dos totais.** Toda consulta nova que some transações
  deve usar `COUNTED_IN_TOTALS`, de `src/lib/account-balance.ts`.
- **Limite de plano** vem da feature `open_finance_connections` (PRO 3, FAMILY 8). No `TRIAL`, 1. Vale ao emitir o token e de novo ao registrar a conexão: item além do limite é apagado.
- **Compra em outra moeda entra em reais.** `amount` da Pluggy vem na moeda da compra (`currencyCode`); o valor
  cobrado está em `amountInAccountCurrency`. Sem ele, fica o valor original e sai um aviso no log. O fingerprint usa
  sempre o valor original.
- **O que o banco apaga sai do app.** A Pluggy nem sempre avisa quando recria uma linha com outro texto. A sincronização
  confere pelo id as pendentes e as recentes que não vieram, e remove só as que o banco confirma que não existem. Sem
  resposta da conta, ou com mais de 20 sumidas de uma vez, nada é removido.
- **Erro antigo só se corrige com releitura completa.** A rotina vê a última semana. `npm run backfill:open-finance --
  --user <id>` compara o histórico inteiro com o banco e só simula; `--apply` grava e gera o arquivo do `--undo`, que vale mesmo se a gravação parar no meio. Depois
  rode `backfill:refunds` e `backfill:transfers`, porque as linhas novas podem ter par.
- **Consentimento vale a cada coleta.** Retirar `openFinance` revoga os itens na Pluggy, e a sincronização também confere o consentimento antes de ler dados.
- **Desconectar mantendo o histórico transforma o dado em manual:** contas, transações e posições voltam a ser editáveis e podem ser apagadas.

## Testar localmente

1. Crie uma aplicação no [Dashboard da Pluggy](https://dashboard.pluggy.ai).
2. No `.env` do core-finance-service:

   ```env
   OPEN_FINANCE_ENABLED=true
   PLUGGY_CLIENT_ID=<client-id>
   PLUGGY_CLIENT_SECRET=<client-secret>
   PLUGGY_WEBHOOK_SECRET=<min-32-chars>
   ```

3. Suba a stack em container (`./scripts/start-stack.sh --build`): `npm run dev` não passa pelo
   gateway, e a CSP só existe na imagem nginx.
4. Rode as migrations e o seed do billing, que cria a feature.
5. Exponha o gateway `:9000` por um túnel HTTPS e registre o webhook:

   ```bash
   node scripts/pluggy-register-webhook.mjs https://<tunel>/open-finance/webhooks/pluggy
   ```

   Sem webhook a primeira carga ainda funciona, porque a confirmação do widget grava um evento no
   inbox. Atualizações posteriores dependem dele, da reconciliação ou do botão "Atualizar".

### Sandbox

No Sandbox use `user-ok` / `password-ok`, ou o CPF `761.092.776-73` no fluxo Open Finance. O guia
da Pluggy lista os usuários que simulam cada erro.

### Com as próprias contas (Meu Pluggy)

Gratuito, até 5 conexões do mesmo titular e sem uso comercial. Conecte os bancos em
[meu.pluggy.ai](https://meu.pluggy.ai), use a mesma conta no Dashboard e defina
`OPEN_FINANCE_EXTRA_CONNECTOR_IDS=200`. Não use isso em produção.

## Antes de abrir a usuários

- [ ] Abrir o widget na imagem nginx real e fechar a lista de domínios na CSP
      (`finwise-hub/security-headers.conf.template`).
- [ ] Validar `pluggy-category-map.ts` contra `GET /categories`.
- [ ] Contrato de Dados. Confirmar com vendas: cobrança por requisição ou por item ativo,
      categorização incluída e frequência do auto-sync.
- [ ] Termos de uso e política de privacidade citando Open Finance.
- [x] LGPD completa: export federado e purge de 30 dias (ondas 4 e 6). As conexões são revogadas no
      `DELETE /me` e os dados locais saem no purge definitivo.
- [ ] `PAYMENTS_ENABLED` ligado, com I3, I4 e I5 resolvidos.
- [ ] Definir `OPEN_FINANCE_ENABLED` e as credenciais no host.

## Conta conectada não aceita lançamento manual

O sync só pareia por `externalId`, `providerId` ou `fingerprint`, então uma linha digitada à mão (ou importada por
arquivo) numa conta conectada seria duplicada na próxima sincronização. Por isso `POST /transactions`,
`/transactions/bulk` (importação por arquivo, o lote inteiro), `/transactions/recurring` (fixo e parcelado) e o `PUT`
que troca o lançamento para uma conta conectada devolvem **409** ("Esta conta é sincronizada com o banco: os
lançamentos vêm do banco. Para lançar à mão, use uma conta manual."). A regra mora em
`assertAccountsAcceptManualEntries` (`core-finance-service/src/lib/account-ownership.ts`), o mesmo critério
(`source: 'open_finance'`) do ajuste de saldo, da transferência e do aporte. Não passam por ela: o sync, a conciliação
abaixo (inserção `source = statement`) e a edição de categoria ou descrição de lançamentos existentes. Regras
recorrentes que já existiam numa conta que depois foi conectada são pausadas: o job não gera a ocorrência, marca a regra
como inativa e retomar devolve 409 (volta a funcionar se a conta voltar a ser manual). Para corrigir diferenças da
fatura, use **Conciliar**.

## Conciliação com a fatura em arquivo

A Pluggy nem sempre entrega todas as linhas de uma fatura (por exemplo, parcelas de compras antigas). Em
**Importar fatura > Conciliar**, o arquivo do banco (.xlsx ou .csv) é comparado com as transações do cartão e a pessoa
confirma o que inserir (`source = statement`) e o que excluir dos totais (módulo `core-finance-service/src/modules/reconciliation`).

Quando a Pluggy passa a entregar uma linha que a conciliação já inseriu, o sync **adota** a linha existente em vez de
duplicar (`findStatementRow` em `open-finance.sync.service.ts`, mesma regra do comparador: valor e direção iguais,
parcela igual ou data a até 3 dias, estabelecimento parecido). A linha adotada vira `open_finance` e sai do import da
conciliação, então excluir esse import nunca apaga dado do banco.
