# UI e Roteamento

## Rotas

`src/App.tsx` possui o registro de rotas e `ProtectedRoute`.

- `/auth`: página pública de auth.
- `/`: dashboard.
- `/transactions`: transações.
- `/import`: inbox de importação de notas fiscais.
- `/analysis`: página de analytics.
- `/budgets`: orçamentos.
- `/investments`: investimentos.
- `/financings`: financiamentos.
- `*`: not found.

## Layout

- Páginas protegidas renderizam diretamente através de `ProtectedRoute`; os componentes de página usam `AppLayout` onde aplicável.
- Navegação fica em `src/components/AppSidebar.tsx`.
- Mantenha adições de rota sincronizadas com a navegação da sidebar e smoke tests.

## Convenções de UI

- Use primitivos de `src/components/ui/`.
- Use `cn()` de `src/lib/utils.ts` para classes condicionais.
- Moeda e datas devem usar `formatCurrency()` e `formatDate()` de `src/lib/mock-data.ts`. Nota: esses ficam em mock-data.ts junto com dados de fixture — code smell conhecido rastreado em `.agents/project/roadmap.md`.
- Novos inputs de data devem usar `src/components/ui/date-input.tsx` quando usuários digitam datas.
- Inputs numéricos financeiros devem aceitar vírgula decimal brasileira ao editar formulários financeiros existentes.
- Gráficos usam Recharts; componentes de tooltip específicos de página atualmente ficam inline nos arquivos de página.

## Tamanho das Páginas

Algumas páginas são grandes. Para mudanças arriscadas, extraia helpers locais apenas quando reduzir duplicação ou clarificar comportamento. Não faça decomposição ampla de páginas durante trabalho de feature não relacionada.
