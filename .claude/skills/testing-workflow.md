---
name: testing-workflow
description: Use ao escrever, corrigir ou revisar testes Jest, mocks, gaps de cobertura ou estrategia de validacao.
---

# Workflow de Testes

Testes devem ser rapidos, deterministicos e cobrir comportamento real.

## Workflow

1. Identifique o comportamento alterado ou novo.
2. Escolha o tipo de teste: unitario (service isolado) ou integracao (`app.inject()`).
3. Escreva o teste antes ou junto com a implementacao.
4. Cubra o caminho feliz e os caminhos de negacao.
5. Execute `npm test` para verificar que passa.
6. Execute `npm run test:coverage` ao fechar funcionalidade e confirme 90%.

## Caminhos de Negacao Obrigatorios

- SUPPORT tentando operacao SUPERADMIN: deve retornar 403.
- Token de admin invalido ou expirado: deve retornar 401.
- Token de usuario final tentando acessar rota admin: deve retornar 401.
- Operacao de escrita sem registro de auditoria: falha de contrato.

## Regras Locais

- Mock do Prisma: `jest.mock('../../lib/prisma')`.
- Mock do Redis: `jest.mock('../../lib/redis')`.
- Mock do `logAdminAction`: verificar se foi chamado em operacoes de escrita.
- Testes de integracao: `app.inject()` com tokens de admin ADMIN_JWT_SECRET.
- Thresholds de cobertura definidos em `jest.config.js`; nao altere sem revisao.
