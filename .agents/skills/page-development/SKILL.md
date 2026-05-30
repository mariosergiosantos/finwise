---
name: page-development
description: Use ao criar ou alterar paginas, rotas, layout, convencoes de UI, shadcn ou graficos Recharts no admin-hub.
---

# Desenvolvimento de Paginas - Admin Hub

Paginas importam hooks e renderam UI; nao contem logica de dados.

## Workflow

1. Importe hook de dominio relevante.
2. Trate estados: loading (Skeleton), error (mensagem), empty state.
3. Use `AdminShell` como wrapper de layout.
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
