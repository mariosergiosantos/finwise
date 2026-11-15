# UI e Roteamento

## Rotas

`src/App.tsx` possui o registro de rotas e `ProtectedRoute`; os componentes de página vêm de
`src/lazy-pages.ts`.

- Públicas e indexáveis (pré-renderizadas, ver `public-pages.md`): `/` (landing; logado vai para
  `/dashboard`), `/funcionalidades`, `/funcionalidades/:slug`, `/privacidade`, `/termos`, `/cookies`.
- Públicas com `noindex`: `/auth`, `/esqueci-senha`.
- Protegidas: `/dashboard`, `/transactions`, `/import`, `/analysis`, `/chat`, `/budgets`, `/accounts`, `/goals`, `/ajuda`,
  `/investments`, `/financings`, `/settings`.
- `/landing`: redirect para `/`. `*`: not found.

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

## Sistema Visual

Direção "neutro com um acento". Tokens em `src/index.css` (espelhados em `admin-hub/src/index.css`).

- **Hierarquia vem do tamanho, não de caixas.** Cada tela tem no máximo um número principal (`<Stat size="hero">`), seguido de uma linha de métricas de apoio (`<StatRow>`) e, por último, tabelas e listas. Não crie um card para cada métrica. Componentes em `src/components/data/Stat.tsx`.
- **Cor carrega significado.** Estrutura usa neutros. `primary` (verde-petróleo) é o único acento: ação primária e item ativo. `positive` / `negative` / `warning` são reservados a dinheiro entrando, saindo e alerta — nunca decoração. `accent` é o cinza de hover (convenção shadcn), não uma cor de destaque.
- **Sem enfeite:** sem gradiente, sombra decorativa, emoji, ícone dentro de caixinha colorida ou animação de entrada. Borda de 1px separa; `Card` não tem sombra.
- **Números:** valores em destaque usam algarismos proporcionais (padrão da fonte). Use a classe `num` (algarismos tabulares) apenas em colunas que precisam alinhar: tabelas, eixos, listas de valores.
- **Estados:** `Badge` tem variantes tonais `positive | negative | warning | neutral`. Vazio usa `src/components/data/EmptyState.tsx` (o que falta + próxima ação). Carregando usa `Skeleton`.
- **Gráficos:** cores vêm de `src/lib/chart-theme.ts` (`chartTheme.series`, paleta categórica em ordem fixa, validada para daltonismo e contraste nos dois temas); eixos com `formatAxisValue`. Não escreva `hsl(...)` nem hex nas páginas. Mais de uma série exige legenda.
- **Fonte:** Geist, auto-hospedada via `@fontsource-variable/geist` (sem requisições ao Google Fonts).
- **Landing** (`src/components/landing/`) usa os mesmos tokens e componentes do app; seções começam com `SectionHeading`.
