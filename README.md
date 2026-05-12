# FinWise Hub

Personal finance management SPA built with React 18, TypeScript, Vite, Tailwind, shadcn/Radix, React Router, and TanStack Query. Consumes a Fastify REST backend at `VITE_API_URL`.

## Features

- Dashboard with monthly income, expenses, and cash flow summary.
- Transactions with filters, CRUD, summaries, and bulk import.
- Import inbox: upload PDF/CSV invoices, review parsed transactions, confirm bulk import.
- Budgets by category, month, and year.
- Analytics: 50-30-20 rule, subscription detection, budget variance, AI insights.
- Investments and financings management.
- JWT-based authentication with refresh token rotation.

## Setup

**Prerequisites:** Node.js 22+, npm, backend API running on port `3333`.

```powershell
npm.cmd install
```

Create `.env` if the backend runs on a different address:

```env
VITE_API_URL=http://localhost:3333
```

```powershell
npm.cmd run dev   # Starts dev server on :8080
```

## Commands

```powershell
npm.cmd run dev        # Vite dev server on :8080
npm.cmd run build      # Production build
npm.cmd run lint       # ESLint
npm.cmd run test       # Vitest once
npm.cmd run test:watch # Vitest watch mode
```

Use `npm.cmd` in PowerShell to avoid execution-policy issues with `npm.ps1`.

## Project Structure

```text
src/
  components/    AppLayout, AppSidebar, and shadcn/Radix primitives in ui/
  hooks/         domain hooks: useAuth, useTransactions, useBudgets, etc.
  lib/           api.ts (HTTP boundary), utils.ts, mock-data.ts
  pages/         route-level page components
  test/          Vitest setup, hook tests, page smoke tests
  App.tsx        providers and route declarations
  main.tsx       React entry point
```

## Operational Endpoints (Backend)

| Endpoint | Purpose |
|---|---|
| `GET /health` | Backend health check |
| `GET /metrics` | Prometheus metrics |
| `GET /docs` | Swagger/OpenAPI |

## Agent Guidance

Read `AGENTS.md` for the full agent router. For context health:

```powershell
.\scripts\agent-health.cmd
```

See `.agents/project/current-state.md` for current implementation status and known quality gaps.
