---
description: Revisao de privacidade e LGPD. Execute ao alterar consentimentos, exportacao de dados ou exclusao de conta.
allowed-tools: Read, Glob, Grep
---

Revise o fluxo de privacidade:

- Consentimentos sao registrados em `UserConsent` e auditados em `ConsentLog`?
- Exportacao de dados inclui todos os dados pessoais do usuario?
- Exclusao de conta define `deletedAt` (soft delete) antes de agendar purge?
- Toda leitura de usuario autenticado checa `deletedAt IS NULL`?
- Usuarios deletados nao aparecem em nenhuma resposta da API?
- Existem testes para: usuario sem consentimento, usuario deletado, exportacao expirada?
