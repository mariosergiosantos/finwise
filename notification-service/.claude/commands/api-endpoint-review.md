---
description: Revisao de endpoint ao adicionar ou alterar API.
---

# API Endpoint Review

- Entrada validada com Zod.
- Endpoint interno protegido por `x-service-token`.
- Erros retornam mensagens concisas.
- Testes `app.inject()` cobrem sucesso e negacao.
