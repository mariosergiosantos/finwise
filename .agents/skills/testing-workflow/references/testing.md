# Testes

## Comandos

Use estes comandos no Windows PowerShell:

```powershell
npm.cmd run lint
npm.cmd run test
npm.cmd run test:covarage
npm.cmd run build
```

`npm` simples pode falhar neste ambiente porque o PowerShell pode bloquear `npm.ps1`.

## Stack de Testes

- Vitest com jsdom.
- Arquivo de setup: `src/test/setup.ts`.
- Wrapper compartilhado: `src/test/test-utils.tsx`.
- Testes de hook ficam em `src/test/hooks/`.
- Smoke tests de páginas ficam em `src/test/pages/`.
- Testes de componentes ficam em `src/test/components/`.

## Estado Atual das Verificações

Em 2026-05-12, verificações locais encontraram:

- `npm.cmd run lint` falha com muitos erros `@typescript-eslint/no-explicit-any`, mais alguns problemas de interface/require do shadcn.
- `npm.cmd run test` está verde: 29 arquivos e 154 testes passando.
- `npm.cmd run test:covarage` está verde com `91%` de `statements`, `74%` de `branches`, `69.58%` de `functions` e `91%` de `lines`.
- Ainda há warnings conhecidos no stderr dos testes: future flags do React Router, um aviso de `act(...)` em `Auth` e warnings de mocks do `recharts` no `Dashboard`.

Quando novos drifts aparecerem, atualize esta referência com data e impacto real.

## Orientações de Testes

- Prefira afirmar comportamento visível ao usuário nos testes de páginas.
- Para hooks, afirme caminhos de endpoint, gating de query, invalidação e formato do contrato retornado.
- Mantenha mocks de teste sincronizados com os wrappers de resposta do backend como `{ data, meta }`.
- Para nova funcionalidade, trate `90%` globais em `statements` e `lines` como requisito mínimo de entrega e meça isso com `npm.cmd run test:covarage`.
