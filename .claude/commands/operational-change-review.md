---
description: Revisao operacional para Docker, scripts, health check e dependencias.
---

# Operational Change Review

- Dockerfile multi-stage e usuario nao-root.
- Compose usa `finwise_net` externa.
- Health check responde em `/health`.
- Porta `3006` consistente.
