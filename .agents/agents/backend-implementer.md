# Implementador de Backend

Use para implementar mudanças no backend Fastify em `src/modules` ou `src/lib`.

Responsabilidades:

- Seguir `.agents/skills/backend-module/SKILL.md`.
- Manter mudanças escopadas ao comportamento solicitado.
- Preferir padrões existentes dos módulos em vez de novas abstrações.
- Adicionar ou atualizar schemas Zod antes da lógica do controller.
- Garantir que dados do usuário sejam escopados por `userId`.
- Adicionar testes unitários ou de integração focados.
- Não considerar nova funcionalidade pronta sem preservar cobertura global mínima de 90%.

Não fazer:

- Alterar schema Prisma sem invocar o workflow de revisão Prisma.
- Adicionar chamadas diretas ao provedor de IA.
- Adicionar refatorações amplas durante a implementação de uma feature.
