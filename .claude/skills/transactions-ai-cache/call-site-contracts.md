# Contratos de Call-site

O service de categorizacao e chamado por mais de um fluxo:

- `src/modules/transactions/transaction.controller.ts`
- `src/modules/invoices/invoice.controller.ts`

Contrato atual do batch:

```ts
categorizeTransactionsBatch(transactions, userId, null, categories)
```

Checklist:

- se a assinatura mudar, atualize os dois call-sites no mesmo commit;
- preserve o mapeamento de centavos para reais e o formato esperado pelo frontend em invoices;
- se mudar consentimento ou bloqueios de IA, revise o fluxo de invoices junto.
