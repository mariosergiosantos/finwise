# CLAUDE.md

Orientacoes equivalentes ao `AGENTS.md` para agentes Claude neste microservico.

Leia primeiro `AGENTS.md`. Use `.claude/skills/` para procedimentos por tarefa e `.claude/commands/` para checklists repetiveis.

Pontos fixos:

- Porta local: `3006`.
- Banco: `notification_db`.
- Stream de pedidos (entrada dos produtores): `notifications.requests`, consumer group `notification-service-intake`.
- Stream de entrega: `notifications.delivery_requests`, consumer group `notification-service-delivery`.
- Autenticacao interna: assinatura Ed25519 do pedido no stream; header `x-service-token` no endpoint HTTP.
- Cobertura: manter 90% global e pelo menos 60% do fluxo funcional automatizado.
