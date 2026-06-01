---
description: Use ao criar, corrigir ou revisar testes Jest, mocks e cobertura neste microservico.
---

# Testing Workflow

1. Testes unitarios devem mockar Prisma, Redis e providers externos.
2. Rotas devem ser testadas com `app.inject()`.
3. O fluxo automatizado minimo deve cobrir enqueue, persistencia, Redis, worker, provider e status.
4. Mantenha 90% global em `npm run test:coverage`.
5. Cubra caminhos negativos de token, validacao, retry e falha final.
