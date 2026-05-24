---
description: Revisao de privacidade e LGPD. Execute ao alterar consentimentos, exportacao de dados, exclusao de conta ou uso de IA condicionado a consentimento.
allowed-tools: Read, Glob, Grep
---

Revise o fluxo de privacidade verificando:

- Todas as rotas usam usuario autenticado e ownership por `userId`.
- Consentimentos mantem defaults corretos e registram auditoria apenas em mudancas reais.
- Exportacoes aplicam rate limit, ownership, expiracao e verificacao de arquivo existente.
- Soft-delete marca `deletedAt`, agenda purge e revoga refresh tokens.
- Fluxos com IA retornam bloqueio explicito quando `aiProcessing` estiver desativado.
- Logs nao expõem dados exportados, caminhos absolutos ou identificadores sensiveis desnecessarios.
- Testes cobrem `403`, `404`, `409`, `410`, `429` e acesso cruzado entre usuarios quando relevante.
