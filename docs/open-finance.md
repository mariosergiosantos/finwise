# Open Finance (Pluggy)

Conecta contas, cartões, investimentos e empréstimos pelo Open Finance, via Pluggy. A
funcionalidade existe no código, mas fica **desligada** por `OPEN_FINANCE_ENABLED=false`: sem a
flag as rotas não são registradas, o worker não sobe e o front não mostra nada.

## Como funciona

```text
finwise-hub ── POST /open-finance/connect-token ──> core ──> Pluggy
     └─ widget (pluggy-connect-sdk, iframe connect.pluggy.ai) ──> Pluggy
Pluggy ── webhook ──> gateway ──> core: valida segredo, grava inbox, responde 200
                                    └─ worker lê a API e grava no core
                                          └─ POST /internal/open-finance/positions ──> wealth
```

- O código vive em `core-finance-service/src/modules/open-finance/`. O core é dono da conexão.
- O webhook é só um sinal: os dados são sempre relidos da API.
- O inbox (`open_finance_webhook_events`) é consumido por `src/workers/open-finance-sync.worker.ts`
  com `FOR UPDATE SKIP LOCKED`. Falha reagenda com espera crescente e desiste após 10 tentativas,
  mantendo o registro com status `failed`.
- A cada 6 horas a reconciliação relê itens sem sincronização há mais de 26 horas e reavalia o
  direito ao plano, porque o fim do trial não gera evento.

## Regras que não podem quebrar

- **Reconectar reutiliza o item.** Criar outro consome a cota mensal do Open Finance por CPF e
  instituição, e reconexões repetidas deixam o usuário sem atualização até o mês seguinte.
- **O `id` da transação não é estável.** O casamento usa `externalId`, `externalProviderId` e
  `fingerprint`, nessa ordem. O tombstone preserva a categoria quando a linha volta com outro id.
- **Sinal do valor não diz nada.** Receita e despesa vêm de `type`.
- **Sincronização nunca sobrescreve o usuário:** `categoryLockedAt` protege a categoria, e
  `excludedFromTotals` só é definido na criação.
- **Dados de terceiros não são persistidos:** `paymentData`, `taxNumber`, `owner` e número completo.
- **Dinheiro entre contas próprias fica fora dos totais.** Toda consulta nova que some transações
  deve usar `COUNTED_IN_TOTALS`, de `src/lib/account-balance.ts`.
- **Limite de plano** vem da feature `open_finance_connections` (PRO 3, FAMILY 8). No `TRIAL`, 1. Vale ao emitir o token e de novo ao registrar a conexão: item além do limite é apagado.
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
   WEALTH_SERVICE_URL=http://wealth-service:3005
   ```

3. Suba a stack em container (`./scripts/start-stack.sh --build`): `npm run dev` não passa pelo
   gateway, e a CSP só existe na imagem nginx.
4. Rode as migrations e o seed do billing, que cria a feature.
5. Exponha o gateway `:9000` por um túnel HTTPS e registre o webhook:

   ```bash
   node scripts/pluggy-register-webhook.mjs https://<tunel>/open-finance/webhooks/pluggy
   ```

   Sem webhook a primeira carga ainda funciona, porque a confirmação do widget grava um evento no
   inbox. Atualizações posteriores dependem dele ou da reconciliação.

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
- [ ] LGPD completa: export federado e purge de 30 dias. As conexões são revogadas no
      `DELETE /me`, mas os dados locais seguem à espera do purge.
- [ ] `PAYMENTS_ENABLED` ligado, com I3, I4 e I5 resolvidos.
- [ ] Definir `OPEN_FINANCE_ENABLED` e as credenciais no host, com `INTERNAL_JWT_PUBLIC_KEYS`
      contendo a chave do core-finance-service no wealth-service.
