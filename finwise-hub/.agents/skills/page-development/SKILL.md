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
- Rota nova precisa entrar em `APP_ROUTE_PATHS` (`src/seo/public-pages.ts`) e no `map $app_route` de `nginx.conf`, senão o nginx responde 404 num F5. Página pública segue `references/public-pages.md`.
- Use `cn()` de `src/lib/utils.ts` para mesclagem de classes.
- Use `formatCurrency()` e `formatDate()` de `src/lib/utils.ts`.
- Novos textos voltados ao usuário em pt-BR.
- Antes de adicionar um novo domínio: defina formato do hook, rota, entrada na sidebar, testes e contrato do backend juntos.
- Nova página ou fluxo novo precisa sair com testes correspondentes e sem derrubar a cobertura global mínima de `90%` em `statements` e `lines`.
- Não decomponha páginas grandes durante trabalho de feature não relacionada.
- **Respeite fronteiras de domínio:** páginas devem importar hooks do arquivo de domínio correto. Nunca importe um hook de domínio A apenas porque a página pertence ao domínio A — verifique se o hook não pertence semanticamente a outro arquivo. Exemplo: dropdowns de categoria em qualquer página usam `useFlatCategories()` de `@/hooks/useUserCategories`, não `useCategories()` de `@/hooks/useTransactions`. Consulte a tabela de domínios em `.agents/skills/react-query-hooks/SKILL.md`.

## Referências

Carregue apenas o que a tarefa precisa:

- Rotas, layout, convenções de UI, Recharts: `references/ui-and-routing.md`
- Páginas públicas, pré-renderização, SEO (landing, funcionalidades, legais): `references/public-pages.md`
