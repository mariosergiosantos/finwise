---
name: testing-workflow
description: Use ao adicionar, corrigir ou revisar testes Vitest, testes de hooks, smoke tests de paginas ou gaps de cobertura no admin-hub.
---

# Workflow de Testes - Admin Hub

Escolha testes com base na fronteira de comportamento.

## Workflow

1. Identifique o comportamento alterado.
2. Escolha: teste de hook (`renderHook`), smoke test de pagina, ou teste de componente.
3. Mock `api.ts` via `vi.mock('../../lib/api')`.
4. Para hooks: afirme estados de loading, sucesso e erro.
5. Para paginas: renderize e afirme elementos criticos.
6. Execute `npm.cmd run test:coverage` ao fechar nova funcionalidade.

## Convencoes

- Arquivos de teste: `*.test.ts` ou `*.test.tsx`.
- Mock de api.ts para isolamento de HTTP.
- Threshold: 90% em statements e lines.
- Exclui: `src/components/ui/**` (componentes shadcn gerados).
