---
description: Revisao de feature de IA. Execute ao adicionar ou alterar um fluxo de IA ou worker neste microservico.
allowed-tools: Read, Glob, Grep
---

Revise o fluxo de IA:

- O fluxo usa `aiAdapter.generate` e nao clientes diretos (gemini.ts, lmstudio.ts)?
- O cache em camadas (`TransactionCache`, `CompanyIntelligence`) e consultado antes de chamar IA?
- O prompt nao contem dados sensiveis (tokens, senhas, PII completo)?
- O JSON retornado pela IA e validado com Zod antes de usar?
- Erros de parsing de JSON de IA sao tratados graciosamente?
- Para workers: XACK e feito somente apos processamento e persistencia bem-sucedidos?
- Para workers: mensagens com erro nao recebem XACK (permanecem para retry)?
- Existe limite de retries para mensagens com falha recorrente (dead letter)?
- Existem testes mockando `aiAdapter.generate` e Redis com respostas validas e invalidas?
