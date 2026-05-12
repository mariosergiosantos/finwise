# Testes

## Comandos

Use estes comandos no Windows PowerShell:

```powershell
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```

`npm` simples pode falhar neste ambiente porque o PowerShell pode bloquear `npm.ps1`.

## Stack de Testes

- Vitest com jsdom.
- Arquivo de setup: `src/test/setup.ts`.
- Wrapper compartilhado: `src/test/test-utils.tsx`.
- Testes de hook ficam em `src/test/hooks/`.
- Smoke tests de páginas ficam em `src/test/pages/`.

## Falhas Conhecidas Atuais

Em 2026-05-11, verificações locais encontraram:

- `npm.cmd run lint` falha com muitos erros `@typescript-eslint/no-explicit-any`, mais alguns problemas de interface/require do shadcn.
- `npm.cmd run test` executa apenas fora do sandbox e falha 10 testes em 6 arquivos.
- Drift de testes comum: testes esperando dados em array enquanto hooks retornam objetos de resposta paginada.
- Testes do `NotFound` esperam texto em inglês enquanto o componente renderiza texto em português.
- Smoke tests de `Transactions` precisam de um mock de `useTransactionsSummary`.

Atualize esta referência após as verificações ficarem verdes.

## Orientações de Testes

- Prefira afirmar comportamento visível ao usuário nos testes de páginas.
- Para hooks, afirme caminhos de endpoint, gating de query, invalidação e formato do contrato retornado.
- Mantenha mocks de teste sincronizados com os wrappers de resposta do backend como `{ data, meta }`.
