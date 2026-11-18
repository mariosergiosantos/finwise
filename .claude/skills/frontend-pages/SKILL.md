---
name: frontend-pages
description: Use ao criar ou alterar páginas, rotas, layout, formulários, componentes shadcn/Radix, gráficos Recharts, páginas públicas e SEO no finwise-hub ou no admin-hub.
---

# Páginas e UI (finwise-hub e admin-hub)

Páginas importam hooks e renderizam UI; não chamam `api.*` nem têm lógica de dados.

## Regras comuns

- Trate os quatro estados: carregando (`Skeleton`, não texto "Carregando..."), erro, vazio e sucesso.
- Formulários: React Hook Form + Zod, dentro do `FormDialog` central (`src/components/ui/form-dialog.tsx`).
- Ação destrutiva (excluir, desativar) pede confirmação em `Dialog`.
- Classes com `cn()`; moeda e data com `formatCurrency()` e `formatDate()` (`src/lib/utils.ts`) ou
  `toLocaleString("pt-BR")`.
- Texto para o usuário em pt-BR.
- Componentes de `src/components/ui/` antes de criar novos. Não refatore página grande durante feature
  não relacionada.
- Página ou fluxo novo sai com smoke test (skill `frontend-testing`).

## Sistema visual (os dois hubs)

Os tokens de `src/index.css` são os mesmos nos dois hubs; mantenha os arquivos iguais.

- No máximo um número em destaque por tela; métricas de apoio em linha; depois tabelas. Não crie um
  card por métrica.
- `primary` é o único acento; `positive`, `negative` e `warning` só para estado.
- Sem gradiente, sombra decorativa, ícone em caixinha colorida ou animação de entrada.
- Gráficos usam o tema de `src/lib/chart-theme.ts`; nada de cor fixa em `hsl(...)` na página.

## finwise-hub

- Rota nova: registre em `src/App.tsx` (dentro de `ProtectedRoute` quando autenticada), na sidebar
  (`src/components/AppSidebar.tsx`), em `APP_ROUTE_PATHS` (`src/seo/public-pages.ts`) e no
  `map $app_route` do `nginx.conf`. Sem os dois últimos, F5 na rota dá 404.
- Domínio novo: defina hook, rota, entrada na sidebar, testes e contrato do backend juntos.
- Página pública (landing, funcionalidades, legais): `references/finwise-hub-public-pages.md`
  (pré-renderização no build, `npm run seo:check`).
- Rotas, layout e Recharts: `references/finwise-hub-ui-and-routing.md`.

## admin-hub

- Layout com `AdminShell` e cabeçalho com `PageHeader` (`src/components/layout/`).
- `RoleGate` esconde do SUPPORT o que é de SUPERADMIN (o admin-service valida de verdade).
- Vazio com `src/components/data/EmptyState.tsx`; métricas com `Stat`/`StatRow` (`src/components/data/Stat.tsx`).
