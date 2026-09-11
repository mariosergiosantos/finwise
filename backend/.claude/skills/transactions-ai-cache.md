---
name: transactions-ai-cache
description: Use ao alterar `transactions.ai.service.ts`, `transaction-cache.service.ts`, `CompanyIntelligence`, categorizacao em lote, call-sites de invoices ou transactions, normalizacao sensivel ou persistencia de cache de categorizacao.
---

# Cache e IA de Transacoes

Este workflow cobre um dos fluxos mais especificos do backend: categorizacao transacional com cache em camadas e fallback de IA.

## Workflow

1. Inspecione `src/modules/transactions/transactions.ai.service.ts`, `src/lib/transaction-cache.service.ts` e os call-sites em `transactions` e `invoices`.
2. Preserve a ordem do pipeline: cache de lote -> historico do usuario -> `CompanyIntelligence` pre-carregado -> batch AI -> fallback individual.
3. Trate `sanitizeData()` como normalizacao canonica para hashing, lookup e inteligencia global.
4. Preserve `source` e proveniencia (`exact_match`, `similar_match`, `ai_generated`) quando o fluxo depender de depuracao ou analise.
5. Quando a assinatura do service mudar, atualize juntos os call-sites de `transaction.controller.ts` e `invoice.controller.ts`.
6. Ao otimizar, prefira `Map`, preload e `Promise.all` antes de criar novas abstracoes.
7. Cubra falhas de persistencia de cache sem perder o resultado funcional da categorizacao.

## Referencias Obrigatorias

- Leia `.claude/skills/transactions-ai-cache/layered-cache-pipeline.md` para a ordem do pipeline e pontos de persistencia.
- Leia `.claude/skills/transactions-ai-cache/normalization-and-provenance.md` para `sanitizeData`, hash e `source`.
- Leia `.claude/skills/transactions-ai-cache/call-site-contracts.md` para dependencias entre service e controllers.
