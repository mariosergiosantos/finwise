---
description: Revisao de feature de IA. Execute ao adicionar ou alterar um fluxo de IA neste microservico.
allowed-tools: Read, Glob, Grep
---

Revise o fluxo de IA:

- O fluxo usa `aiAdapter.generate` e nao clientes diretos (gemini.ts, lmstudio.ts)?
- O feature gate e verificado antes de chamar IA?
- O prompt nao contem dados sensiveis (tokens, senhas, PII completo)?
- O JSON retornado pela IA e validado com Zod antes de usar?
- Erros de parsing de JSON de IA sao tratados graciosamente?
- O cache de categorizacao (`TransactionCache`, `CompanyIntelligence`) e checado antes de chamar IA?
- Existem testes mockando `aiAdapter.generate` com respostas validas e invalidas?
- O comportamento de fallback (Gemini -> LM Studio) e coberto por testes ou documentado?
