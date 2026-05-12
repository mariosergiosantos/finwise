---
name: page-development
description: Use ao adicionar ou modificar páginas, rotas, componentes de layout ou primitivos de UI.
---

# Desenvolvimento de Páginas

Use ao trabalhar em:

- `src/pages/` — componentes de página no nível de rota.
- `src/App.tsx` — declarações de rotas e `ProtectedRoute`.
- `src/components/AppSidebar.tsx` — navegação.
- `src/components/ui/` — primitivos shadcn/Radix.

## Regras Chave

- Páginas importam apenas hooks; não devem chamar `api.*` diretamente.
- Registre novas rotas em `App.tsx`; adicione entradas na sidebar em `AppSidebar.tsx`.
- Use `cn()` de `src/lib/utils.ts` para mesclagem de classes.
- Use `formatCurrency()` e `formatDate()` de `src/lib/mock-data.ts` (não utils.ts — dívida conhecida, ainda não migrada).
- Novos textos voltados ao usuário em pt-BR.
- Antes de adicionar um novo domínio: defina formato do hook, rota, entrada na sidebar, testes e contrato do backend juntos.
- Nova página ou fluxo novo precisa sair com testes correspondentes e sem derrubar a cobertura global mínima de `90%` em `statements` e `lines`.
- Não decomponha páginas grandes durante trabalho de feature não relacionada.

## Referências

Carregue apenas o que a tarefa precisa:

- Rotas, layout, convenções de UI, Recharts: `references/ui-and-routing.md`
