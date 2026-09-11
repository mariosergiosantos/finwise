# Dark Mode — Tela de Configurações

**Data:** 2026-05-18  
**Status:** Aprovado

## Contexto

Adicionar suporte a tema escuro (dark mode) no FinWise Hub, com opção de seguir a preferência do sistema operacional. Acessível via nova aba "Aparência" em `/settings`.

Infraestrutura já presente: `next-themes` v0.3.0 instalado, Tailwind com `darkMode: ["class"]`, todas as cores como CSS custom properties.

## Opções de tema

- **Claro** — tema claro fixo
- **Escuro** — tema escuro fixo
- **Sistema** — segue a preferência do dispositivo (padrão inicial)

## UI

Aba "Aparência" com 3 radio cards empilhados (ícone + label). "Sistema" inclui subtítulo descritivo. Seleção imediata, sem botão "Salvar".

## Persistência

`next-themes` grava em `localStorage` (chave `theme`). Sem backend.

## Arquitetura

- `ThemeProvider` de `next-themes` envolve o app em `App.tsx`
- Bloco `.dark { }` com variáveis HSL em `src/index.css`
- Componente `AppearanceTab` usa `useTheme()` de `next-themes`

## Paleta dark mode

| Variável | Valor |
|---|---|
| `--background` | `222 47% 8%` |
| `--foreground` | `210 40% 96%` |
| `--card` | `222 47% 11%` |
| `--card-foreground` | `210 40% 96%` |
| `--popover` | `222 47% 11%` |
| `--popover-foreground` | `210 40% 96%` |
| `--primary` | `217 91% 65%` |
| `--primary-foreground` | `222 47% 8%` |
| `--secondary` | `222 47% 15%` |
| `--secondary-foreground` | `210 40% 96%` |
| `--muted` | `222 47% 15%` |
| `--muted-foreground` | `215 20% 60%` |
| `--accent` | `160 84% 40%` |
| `--accent-foreground` | `0 0% 100%` |
| `--destructive` | `0 72% 51%` |
| `--destructive-foreground` | `210 40% 98%` |
| `--border` | `222 47% 18%` |
| `--input` | `222 47% 18%` |
| `--ring` | `217 91% 65%` |
| `--sidebar-background` | `222 47% 6%` |
| `--sidebar-foreground` | `213 31% 91%` |
| `--sidebar-primary` | `160 84% 39%` |
| `--sidebar-primary-foreground` | `0 0% 100%` |
| `--sidebar-accent` | `217 33% 12%` |
| `--sidebar-accent-foreground` | `213 31% 91%` |
| `--sidebar-border` | `217 33% 12%` |
| `--sidebar-ring` | `160 84% 39%` |
| `--sidebar-muted` | `220 9% 46%` |
| `--positive` | `160 84% 39%` |
| `--negative` | `0 72% 51%` |
| `--warning` | `38 92% 50%` |
| `--chart-1` | `217 91% 65%` |
| `--chart-2` | `160 84% 39%` |
| `--chart-3` | `38 92% 50%` |
| `--chart-4` | `280 65% 60%` |
| `--chart-5` | `200 80% 50%` |
