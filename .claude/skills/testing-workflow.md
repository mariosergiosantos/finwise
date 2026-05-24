---
name: testing-workflow
description: Use ao adicionar, corrigir, selecionar ou revisar testes Jest, testes de integracao, mocks, gaps de cobertura ou estrategia de validacao neste backend.
---

# Workflow de Testes

Escolha testes com base na fronteira de comportamento, nao na contagem de arquivos.

## Workflow

1. Identifique o comportamento alterado.
2. Escolha teste unitario, de integracao, ou ambos.
3. Reutilize mocks compartilhados.
4. Afirme comportamento observavel e contratos internos criticos.
5. Cubra o caminho de falha de maior risco.
6. Em nova funcionalidade, planeje testes suficientes para manter os thresholds globais de cobertura em 90%.
7. Mantenha os testes legiveis, coesos e com poucos niveis de indirecao.
8. Execute o comando de menor escopo util.
9. Ao fechar nova funcionalidade ou mudanca com impacto relevante em branches, execute `npm run test:coverage`.

## Referencias Obrigatorias

- Leia `.claude/skills/testing-workflow/unit-tests.md` para testes de controller, service e lib.
- Leia `.claude/skills/testing-workflow/integration-tests.md` para testes de ciclo de vida Fastify.
- Leia `.claude/skills/testing-workflow/mocks.md` para convencoes de mock.
