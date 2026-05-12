---
name: testing-workflow
description: Use ao adicionar, corrigir, selecionar ou revisar testes Jest, testes de integração, mocks, gaps de cobertura ou estratégia de validação neste backend.
---

# Workflow de Testes

Escolha testes com base na fronteira de comportamento, não na contagem de arquivos.

## Workflow

1. Identifique o comportamento alterado.
2. Escolha teste unitário, de integração, ou ambos.
3. Reutilize mocks compartilhados.
4. Afirme comportamento observável e contratos internos críticos.
5. Cubra o caminho de falha de maior risco.
6. Execute o comando de menor escopo útil.

## Referências Obrigatórias

- Leia `references/unit-tests.md` para testes de controller, service e lib.
- Leia `references/integration-tests.md` para testes de ciclo de vida Fastify.
- Leia `references/mocks.md` para convenções de mock.
