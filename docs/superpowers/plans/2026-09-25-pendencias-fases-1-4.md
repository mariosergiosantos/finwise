# Pendências da correção dos bugs do E2E (fases 1 a 4)

Este documento registra o que ficou de fora da branch `worktree-fix-bugs-e2e-2026-09-24`: fases 1 a 4 do plano `2026-09-24-correcao-bugs-fases-1-4.md`. A lista vem da revisão final da branch inteira (2026-09-25) e das decisões tomadas durante a execução. Serve de entrada para o plano das fases 5 e 6.

## Bloqueiam ligar `PAYMENTS_ENABLED`

Hoje os pagamentos estão desligados em todos os ambientes. Antes de ligá-los, e antes da prova ao vivo com Stripe da Fase 6, estes três itens precisam de correção:

- **I3: o botão "Free" cancela na hora.**
  - Onde: `finwise-hub/src/components/settings/PlanTab.tsx`, junto com a correção do bug 4.
  - Problema: com o gateway ligado, o `PUT /subscriptions/me/plan {FREE}` cancela no Stripe imediatamente, sem aviso e sem proporcional.
  - O `BillingSection` da mesma tela oferece o outro comportamento: cancelar no fim do período e manter o acesso até lá.
  - Correção, uma das duas:
    - mandar o "Free" para o cancelamento no fim do período quando houver assinatura no gateway;
    - ou mostrar uma confirmação dizendo que o acesso termina agora e que não há reembolso.
- **I4: evento de webhook com falha nunca é reprocessado.**
  - Onde: `billing-service/src/modules/payments/payment.service.ts`.
  - Existia antes da branch.
  - Problema: quando o Stripe reenvia o evento, o conflito de `providerEventId` responde 200 sem olhar o status. Um `checkout.session.completed` que falhou por erro transitório deixa o usuário cobrado e sem acesso.
  - Correção: no conflito, se o evento estiver FAILED (ou RECEIVED antigo), assumir o evento com `updateMany` e rodar `applyEvent` de novo.
- **I5: checkout de um plano pago para outro deixa a assinatura antiga cobrando.**
  - Onde: `handleCheckoutCompleted`.
  - Existia antes da branch.
  - Problema: o `providerSubscriptionId` é sobrescrito e a assinatura antiga continua ativa no gateway. A cobrança fica em dobro.
  - Correção, uma das duas:
    - recusar o checkout enquanto houver assinatura ligada ACTIVE, TRIAL ou PAST_DUE;
    - ou cancelar a assinatura anterior no `checkout.completed`.

## Backlog técnico

- **I2: o upload com IA estoura o tempo.**
  - O cliente core-finance → ai-service corta em 15 s, e o nginx também corta `/transactions/*` em 15 s. A IA pode levar até 50 s.
  - Em timeout, a categorização cai em "Outros" e a extração volta vazia, sem aviso. O navegador pode receber 504 enquanto a importação é gravada, e quem tenta de novo importa o arquivo duas vezes.
  - Opções:
    - processar a categorização do upload pelo fluxo assíncrono (stream);
    - ou alinhar os tempos: cliente em cerca de 55 s, `location = /transactions/upload` com 60 s e chave de deduplicação da importação.
- **Bug 13: datas de período erradas.** Nas versões recentes do Stripe, `invoice.period_start/period_end` são do item, não da assinatura. `currentPeriodEnd` e as datas de faturas e e-mails saem erradas; o acesso não é afetado. Conferir na rodada ao vivo com Stripe.
- **M1: 404 do Mercado Pago.** Qualquer 404 do Mercado Pago conta como "assinatura já cancelada". Exigir o formato de erro do Mercado Pago, como a correção C6.2 fez para o Stripe.
- **M3: orçamento de tempo da IA.**
  - O orçamento de 50 s não conta as chamadas feitas antes da IA: billing, auth e core-finance. No pior caso passa de 60 s.
  - A chamada ao provedor que estourou o tempo não é cancelada: falta `AbortSignal`.
- **M4: logs perdidos.** Os loggers criados no carregamento do módulo em `wealth-service/src/lib/data-scope.ts` e `core-finance-service/src/lib/data-scope.ts` ficam presos ao logger desligado. Conferir também `notification-service/src/providers/email-notification.provider.ts`. Corrigir em `logger-instance.ts` de cada serviço, resolvendo o logger no momento da chamada.
- **M8: chaves de feature copiadas.** As chaves existem em 4 serviços sem nenhuma checagem de divergência. Adicionar um teste ou uma checagem no CI de que cada subconjunto está contido nas chaves do billing.
- **Features só no seed.** `accounts_active` e `goals_active` estão no `seed.ts` do billing, mas em nenhuma migration. Um banco criado só com `migrate deploy` fica sem elas.
- **Pequenos ajustes:**
  - o `HEALTHCHECK` do Dockerfile do notification-service aponta para a porta 3003 em vez da 3006 (só afeta dev);
  - o tipo `Insight` do Dashboard usa `'general'` em vez de `'tip'`;
  - as rotas `/internal/insights` GET/POST não têm chamador e podem ser removidas;
  - os workers de stream não param de forma graciosa.

## Verificações que dependem do merge

- ~~**Bug 14:** rodar `insights de IA` com `--repeat-each 5` depois do merge.~~ Feito em 2026-09-26: o gateway de dev foi recriado com a configuração da `main` e o teste passou 5/5.
- **Observação da mesma rodada:** quando a cota gratuita do Gemini (15 req/min) estoura e não há Ollama local, `POST /ai-insights/generate` responde 500 genérico ("Erro ao gerar insights financeiros."). O certo seria 503 (provedor de IA indisponível), como os outros casos de dependência fora do ar.
- **Passo 9 da Tarefa 4.4:** conferência manual no navegador de um usuário FREE e depois PRO (cards de upgrade, uma única requisição 402 por recurso, acesso imediato após o upgrade).
