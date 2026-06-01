---
description: Use ao criar ou alterar rotas, controllers, schemas Zod, services e comportamento de endpoints neste microservico.
---

# Service Module

1. Preserve controllers finos: parse, chamada ao service e resposta HTTP.
2. Valide toda entrada com Zod na borda da rota.
3. Mantenha endpoints internos sob `/internal` com `verifyServiceToken`.
4. Publique novas entregas pelo `NotificationService`; nao chame Redis diretamente em controllers.
5. Adicione testes de service e `app.inject()` para caminhos de sucesso, validacao e autorizacao.
