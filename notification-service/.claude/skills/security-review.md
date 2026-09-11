---
description: Use ao alterar service token, variaveis de ambiente, providers externos, logs ou payloads sensiveis.
---

# Security Review

1. Endpoints internos exigem `x-service-token`.
2. `SERVICE_TOKEN` deve ter no minimo 16 caracteres.
3. Nao logue SMTP password, tokens, corpo completo sensivel ou headers de autenticacao.
4. `.env.example` deve listar variaveis sem valores reais.
5. Erros ao cliente devem ser concisos; detalhes ficam apenas em logs internos.
