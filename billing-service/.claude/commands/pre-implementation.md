---
description: Checklist de pre-implementation. Execute antes de desenhar ou iniciar uma nova implementacao neste microservico.
allowed-tools: Read, Glob, Grep
---

Antes de codar, confirme:

- A menor skill relevante em `.claude/skills/` foi carregada.
- Existe um modulo maduro similar para usar como referencia.
- A fronteira da mudanca esta clara: rota, controller, service, Prisma ou `src/lib`.
- A regra de Clean Code e SOLID sera aplicada de forma pragmatica.
- O ponto de validacao Zod, ownership por `userId` e controles de auth estao definidos.
- Se a mudanca altera plano de usuario: publicacao do evento `billing.plan_updated` esta planejada.
- O menor conjunto de testes necessario para manter 90% de cobertura foi identificado.
- Se a mudanca alterar governanca ou arquitetura, os arquivos de contexto a atualizar estao mapeados.
