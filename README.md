# FinWise Hub

FinWise Hub is a personal finance management SPA built with React, TypeScript, Vite, Tailwind, shadcn/Radix, React Router, and TanStack Query.

The frontend consumes a local REST API through `src/lib/api.ts`. The default backend URL is `http://localhost:3333`, configurable with `VITE_API_URL`.

## Features

- Dashboard with monthly financial summary.
- Transactions with filters, CRUD actions, summaries, and bulk import support.
- Import inbox for invoice/statement parsing and review.
- Budgets by category, month, and year.
- Analytics for financial rules, subscriptions, budget variance, and AI insights.
- Investments and financings management.
- JWT-based authentication through the backend API.

## Setup

Prerequisites:

- Node.js.
- npm.
- Backend API running locally on port `3333`, unless `VITE_API_URL` points elsewhere.

Install dependencies:

```powershell
npm.cmd install
```

Create `.env` when needed:

```env
VITE_API_URL=http://localhost:3333
```

Run locally:

```powershell
npm.cmd run dev
```

## Commands

```powershell
npm.cmd run dev
npm.cmd run build
npm.cmd run lint
npm.cmd run test
npm.cmd run test:watch
```

Use `npm.cmd` in PowerShell to avoid execution-policy issues with `npm.ps1`.

## Project Structure

```text
src/
  components/    shared components and shadcn/Radix primitives
  hooks/         domain hooks that call the API wrapper
  lib/           API wrapper, utilities, mock data
  pages/         route-level page components
  test/          Vitest setup, hook tests, page smoke tests
  App.tsx        providers and routes
  main.tsx       React entrypoint
```

## Agent Guidance

AI agents should start with:

```text
AGENTS.md
.agents/skills/finwise-frontend/SKILL.md
```

For context checks:

```powershell
.\scripts\agent-health.cmd
```
