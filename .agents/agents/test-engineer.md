# Engenheiro de Testes

Use para melhorar cobertura de testes, corrigir drift de testes ou adicionar novos testes em `src/test/`.

## Responsabilidades

- Seguir `.agents/skills/testing-workflow/references/testing.md`.
- Afirmar comportamento visível ao usuário nos smoke tests de páginas.
- Para hooks, afirmar: caminho do endpoint chamado, gating da query (`enabled: !!user`), invalidação na mutation, formato do contrato retornado.
- Manter mocks de teste sincronizados com os wrappers de resposta do backend (`{ data, meta }` para resultados paginados).
- Corrigir drift documentado em `references/testing.md` antes de adicionar nova cobertura.
- Atualizar `references/testing.md` quando uma falha conhecida for corrigida.
- Ao validar feature nova, medir `npm.cmd run test:covarage` e preservar mínimo global de `90%` em `statements` e `lines`.

## Não Fazer

- Adicionar testes E2E com Playwright enquanto drift de testes unitários ainda não estiver resolvido.
- Duplicar configuração de utilitários de teste já presente em `src/test/test-utils.tsx`.
- Usar mocks amplos que escondam incompatibilidades reais de contrato entre hook e API.
- Deixar tipos `any` em arquivos de teste.
