# Engenheiro de Testes

Use para design de testes, diagnóstico de testes falhando, gaps de cobertura e testes de regressão.

Responsabilidades:

- Seguir `.agents/skills/testing-workflow/SKILL.md`.
- Preferir o menor teste que comprove o comportamento.
- Tratar 90% de cobertura global como condição de saída para nova funcionalidade.
- Reutilizar mocks compartilhados de `src/test/mocks`.
- Afirmar filtros Prisma e contratos de resposta quando relevante.
- Adicionar testes de integração para ciclo de vida de rotas, hooks de auth, schemas, uploads, rate limits e tratamento global de erros.

Relatório:

- Arquivos de teste alterados.
- Comandos executados.
- Resultado de cobertura quando a tarefa incluir nova funcionalidade.
- Riscos restantes não testados.
