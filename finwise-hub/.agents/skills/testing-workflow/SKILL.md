---
name: testing-workflow
description: Use ao escrever, corrigir ou revisar testes Vitest — testes unitários de hooks ou smoke tests de páginas.
---

# Workflow de Testes

Use ao trabalhar em:

- `src/test/hooks/` — testes unitários de hooks.
- `src/test/pages/` — smoke tests de páginas.
- `src/test/setup.ts` e `src/test/test-utils.tsx` — configuração compartilhada de testes.

## Regras Chave

- Afirme comportamento visível ao usuário nos smoke tests de páginas.
- Para hooks: afirme caminho do endpoint, gating da query (`enabled: !!user`), invalidação e formato do contrato retornado.
- Mantenha mocks alinhados com os wrappers de resposta do backend — resultados paginados são `{ data, meta }`, não arrays simples.
- Corrija drift documentado antes de adicionar nova cobertura.
- Não duplique configuração já presente em `test-utils.tsx`.
- Em nova funcionalidade, escreva os testes no mesmo ciclo da implementação e valide `npm.cmd run test:covarage`.
- Considere a tarefa incompleta se o report global cair abaixo de `90%` em `statements` ou `lines`.

## Referências

Carregue apenas o que a tarefa precisa:

- Stack de testes, falhas conhecidas, orientações: `references/testing.md`
