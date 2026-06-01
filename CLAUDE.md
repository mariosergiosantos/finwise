# CLAUDE.md

Orientacoes equivalentes ao `AGENTS.md` para agentes Claude neste microservico.

Leia primeiro `AGENTS.md`. Use `.claude/skills/` para procedimentos por tarefa e `.claude/commands/` para checklists repetiveis.

Pontos fixos:

- Porta local: `3006`.
- Banco: `notification_db`.
- Stream de entrega: `notifications.delivery_requests`.
- Consumer group: `notification-service-delivery`.
- Autenticacao interna: header `x-service-token`.
- Cobertura: manter 90% global e pelo menos 60% do fluxo funcional automatizado.
