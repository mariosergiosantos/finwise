# Checklist de Revisão de Feature

Use ao adicionar uma nova página, hook ou domínio.

- Novo hook está em `src/hooks/`; query key inclui `user?.id`; com gate `enabled: !!user`.
- Página importa apenas hooks, não `api.*`.
- Mutation invalida famílias de query key relacionadas no sucesso.
- Rota está registrada em `src/App.tsx`; entrada na sidebar adicionada em `AppSidebar.tsx` se visível ao usuário.
- Smoke test adicionado em `src/test/pages/`.
- Testes de hook adicionados em `src/test/hooks/`.
- Novos textos voltados ao usuário estão em pt-BR.
- Estado de carregamento e estado de erro tratados.
- Contrato da API do backend verificado (endpoint existe, formato de resposta confirmado).
