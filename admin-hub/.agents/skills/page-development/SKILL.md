---
name: page-development
description: Use ao criar ou alterar paginas, rotas, layout, convencoes de UI, shadcn ou graficos Recharts no admin-hub.
---

# Desenvolvimento de Paginas - Admin Hub

Paginas importam hooks e renderam UI; nao contem logica de dados.

## Workflow

1. Importe hook de dominio relevante.
2. Trate estados: loading (Skeleton), error (mensagem), empty state.
3. Use `AdminShell` como wrapper de layout e `PageHeader` (`src/components/layout/PageHeader.tsx`) para titulo, descricao e acoes da pagina.
4. Use `RoleGate` para funcionalidades restritas por role.
5. Use componentes shadcn/Radix existentes de `src/components/ui/`.
6. Para formularios: React Hook Form + Zod.
7. Para graficos: Recharts com dados de hook.
8. Para confirmacao de acoes destrutivas: `Dialog` shadcn.
9. Adicione smoke test cobrindo renderizacao e interacao critica.

## Regras Locais

- Paginas nao chamam `api.*` diretamente.
- Textos voltados ao usuario em pt-BR.
- Acoes destrutivas (delete, desativar) precisam de dialogo de confirmacao.
- RoleGate oculta UI de SUPERADMIN para SUPPORT.

## Sistema Visual

Mesmos tokens do finwise-hub (`src/index.css`, mantenha os dois arquivos iguais). O admin se distingue pelo selo "Admin" na sidebar, nao por outra cor.

- Hierarquia pelo tamanho: no maximo um `<Stat size="hero">` por tela, metricas de apoio em `<StatRow>` (`src/components/data/Stat.tsx`), depois tabelas. Nao crie um card por metrica.
- Cor carrega significado: `primary` e o unico acento (acao primaria, item ativo); `positive` / `negative` / `warning` sao reservados a estado. `accent` e o cinza de hover.
- Sem gradiente, sombra decorativa, icone em caixinha colorida ou animacao de entrada.
- Vazio usa `src/components/data/EmptyState.tsx`; carregando usa `Skeleton`, nao texto "Carregando...".
- Graficos usam `src/lib/chart-theme.ts` (`chartTheme.series`, `formatAxisValue`); nada de `hsl(...)` fixo nas paginas.
- Numeros e datas no padrao pt-BR (`toLocaleString("pt-BR")`); classe `num` em colunas que precisam alinhar.
