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

- Ownership violado: userId diferente do recurso.
- Enum invalido: tipo ou status fora do dominio.
- Status invalido: operacao em recurso com status terminal.
- Recurso nao encontrado: ID inexistente.

## Regras Locais

- Mock do Prisma: `jest.mock('../../lib/prisma')`.
- Testes de integracao: `app.inject()` com headers de autenticacao.
- Dados de borda financeiros: investimento zerado, financiamento quitado, taxa zero.
- Thresholds de cobertura definidos em `jest.config.js`; nao altere sem revisao.
