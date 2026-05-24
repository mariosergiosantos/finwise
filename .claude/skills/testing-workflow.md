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
6. Em nova funcionalidade, planeje testes suficientes para manter os thresholds globais de cobertura em 90%.
7. Execute o comando de menor escopo útil.
8. Ao fechar nova funcionalidade ou mudança com impacto relevante em branches, execute `npm run test:coverage`.

## Referências Obrigatórias

- Leia `.claude/skills/testing-workflow/unit-tests.md` para testes de controller, service e lib.
- Leia `.claude/skills/testing-workflow/integration-tests.md` para testes de ciclo de vida Fastify.
- Leia `.claude/skills/testing-workflow/mocks.md` para convenções de mock.
