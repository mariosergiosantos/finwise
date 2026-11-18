---
name: frontend-testing
description: Use ao escrever, corrigir ou revisar testes Vitest no finwise-hub ou no admin-hub (testes de hooks, smoke tests de páginas, componentes) ou ao medir a cobertura de 90%.
---

# Testes de frontend (Vitest)

## Comandos (PowerShell)

```powershell
npm.cmd run test -- src/test/hooks/useBudgets   # escopo pequeno
npm.cmd run test:coverage                         # fechamento de feature: 90% em statements e lines
npm.cmd run lint
```

## Regras

- Hook: afirme o endpoint chamado, o gating (`enabled: !!user`), a query key (com `scope` quando for
  dado em escopo familiar), a invalidação no sucesso da mutation e o formato do contrato.
- Página: smoke test que afirma o que o usuário vê e a interação crítica.
- Mocks seguem o formato real do backend: paginado é `{ data, meta }`, não array solto. Mock amplo que
  esconde contrato quebrado não serve.
- Não duplique o setup que já está em `test-utils.tsx` / `setup.ts`.
- Sem `any` em teste.
- Feature nova: testes no mesmo ciclo da implementação; a tarefa não termina abaixo de 90%.
- E2E de ponta a ponta não fica aqui: é o pacote `e2e/` da raiz (agent `qa-engineer`).

## Onde ficam

| Hub | Testes | Observação |
|---|---|---|
| finwise-hub | `src/test/hooks/`, `src/test/pages/`, `src/test/components/` | utilitários em `src/test/test-utils.tsx`; detalhes em `references/finwise-hub-testing.md` |
| admin-hub | `*.test.ts(x)` ao lado do código | mock de `api.ts` com `vi.mock`; `src/components/ui/**` fica fora da cobertura |
