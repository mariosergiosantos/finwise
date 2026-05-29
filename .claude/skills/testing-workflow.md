---
name: testing-workflow
description: Use ao adicionar, corrigir ou revisar testes Jest, mocks, gaps de cobertura ou estrategia de validacao neste microservico.
---

# Workflow de Testes

Escolha testes com base na fronteira de comportamento, nao na contagem de arquivos.

## Workflow

1. Identifique o comportamento alterado.
2. Escolha teste unitario, de integracao, ou ambos.
3. Afirme comportamento observavel e contratos internos criticos.
4. Cubra o caminho de falha de maior risco.
5. Em nova funcionalidade, planeje testes para manter thresholds de 90%.
6. Mantenha os testes legiveis, coesos e com poucos niveis de indirecao.
7. Execute `npm test` para testes unitarios.
8. Execute `npm run test:coverage` ao fechar nova funcionalidade.

## Convencoes

- Testes unitarios mockam Prisma, Redis e clientes externos.
- Testes de integracao usam `app.inject()` do Fastify.
- Caminhos de negacao obrigatorios: token invalido, ownership violado, plano invalido, cupom expirado.
