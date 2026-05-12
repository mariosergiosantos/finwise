# FinWise Hub

SPA de gestão financeira pessoal construída com React 18, TypeScript, Vite, Tailwind, shadcn/Radix, React Router e TanStack Query. Consome um backend REST Fastify em `VITE_API_URL`.

## Funcionalidades

- Dashboard com resumo mensal de receitas, despesas e fluxo de caixa.
- Transações com filtros, CRUD, resumos e importação em lote.
- Inbox de importação: upload de faturas PDF/CSV, revisão das transações extraídas e confirmação do lote.
- Orçamentos por categoria, mês e ano.
- Análises: regra 50-30-20, detecção de assinaturas, variação de orçamento e insights de IA.
- Gestão de investimentos e financiamentos.
- Autenticação JWT com rotação de refresh token.

## Configuração

**Pré-requisitos:** Node.js 22+, npm, backend rodando na porta `3333`.

```powershell
npm.cmd install
```

Crie o `.env` se o backend estiver em outro endereço:

```env
VITE_API_URL=http://localhost:3333
```

```powershell
npm.cmd run dev   # Inicia o servidor de desenvolvimento em :8080
```

## Comandos

```powershell
npm.cmd run dev        # Servidor de desenvolvimento Vite em :8080
npm.cmd run build      # Build de produção
npm.cmd run lint       # ESLint
npm.cmd run test       # Vitest (execução única)
npm.cmd run test:watch # Vitest em modo watch
```

Use `npm.cmd` no PowerShell para evitar problemas de política de execução com `npm.ps1`.

## Estrutura do Projeto

```text
src/
  components/    AppLayout, AppSidebar e primitivos shadcn/Radix em ui/
  hooks/         hooks de domínio: useAuth, useTransactions, useBudgets, etc.
  lib/           api.ts (fronteira HTTP), utils.ts, mock-data.ts
  pages/         componentes de página por rota
  test/          configuração Vitest, testes de hooks, smoke tests de páginas
  App.tsx        providers e declaração de rotas
  main.tsx       entrada da aplicação React
```

## Endpoints Operacionais (Backend)

| Endpoint | Finalidade |
|---|---|
| `GET /health` | Health check do backend |
| `GET /metrics` | Métricas Prometheus |
| `GET /docs` | Swagger / OpenAPI |

## Orientação para Agentes

Leia `AGENTS.md` para o roteador completo de agentes. Para verificação de contexto:

```powershell
.\scripts\agent-health.cmd
```

Consulte `.agents/project/current-state.md` para o estado atual da implementação e lacunas de qualidade conhecidas.
