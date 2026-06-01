---
description: Use ao alterar Dockerfile, docker-compose, scripts npm, health checks ou dependencias neste microservico.
---

# Operations Quality

1. Dockerfile deve ser multi-stage, usar Node fixo e usuario nao-root.
2. `docker-compose.yml` deve usar `finwise_net` externa e todas as variaveis obrigatorias.
3. `GET /health` deve responder sem depender de SMTP externo.
4. Scripts npm devem incluir `dev`, `build`, `start`, `test`, `test:coverage`.
5. Porta padrao do servico: `3006`.
