# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development
npm run dev              # Start dev server with hot-reload (tsx watch)
npm run build            # Compile TypeScript → ./build
npm start                # Run production build

# Testing
npm test                 # Run unit tests (src/modules/**/*.test.ts)
npm run test:integration # Run integration tests (src/test/integration)
npm run test:all         # Run all tests
npm run test:watch       # Watch mode
npm run test:coverage    # Generate coverage report (70% threshold)

# Database
npx prisma migrate dev   # Apply migrations in dev
npx prisma generate      # Regenerate Prisma client after schema changes
npx prisma studio        # Open Prisma Studio GUI
```

## Architecture

The app is a **Fastify 5** REST API with TypeScript, PostgreSQL (via Prisma), and dual AI providers (Gemini primary, Ollama fallback).

### Module Structure

All business logic lives in `src/modules/`, one directory per domain. Every module follows the same layered pattern:

```
module.routes.ts     → Route definitions + Zod input/output schemas
module.controller.ts → HTTP handlers (parse request, call service, send response)
module.schema.ts     → Zod validation schemas shared across the module
module.service.ts    → Business logic, Prisma queries, AI calls
module.test.ts       → Unit tests using jest-mock-extended
```

Modules: `auth`, `analytics`, `budgets`, `financings`, `imported-files`, `invoices`, `investments`, `transactions`.

### Request Lifecycle

```
Request → JWT verify → Log context (correlationId, userId) → Request logger → Route handler → Controller → Service → Response
```

Middleware registration order in `src/app.ts` matters — log context must run before request logger to capture userId.

### Shared Infrastructure (`src/lib/`)

- **`ai-adapter.ts`** — `AIAdapter` class: sends prompts to Gemini, falls back to Ollama on failure. All AI calls go through here.
- **`logger.ts` + `logger.decorator.ts`** — `@Logged` class decorator auto-logs method entry/exit/duration/errors. Apply it to service classes.
- **`prisma.ts`** — Singleton Prisma client using the native `pg` adapter (PrismaPg). Import `prisma` from here.
- **`schemas.ts`** — Reusable Zod schemas (pagination, UUID params, date ranges).

### AI Integration

`TransactionAIService` (`src/modules/transactions/`) categorizes transactions, detects duplicates, and suggests descriptions. `InvoiceParserService` extracts transactions from uploaded PDF bank statements. Both use `AIAdapter` and validate AI JSON responses with Zod before trusting them.

### Environment Variables

Required vars (see `.env.example`): `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, `ENCRYPTION_KEY` (exactly 32 chars). Optional: `OLLAMA_HOST`, `OLLAMA_MODEL`. All env vars are validated at startup via Zod in `src/config/env.ts` — the server will not start if any required var is missing.

### Testing Patterns

Unit tests mock the Prisma client and AI adapter via `jest-mock-extended`. Integration tests in `src/test/integration/` run against a real test database (configured in `jest.setup.ts`). Coverage threshold is 70% across branches, functions, and lines.

### API Documentation

Swagger UI auto-generated from Zod schemas is available at `/docs` in development. Prometheus metrics at `/metrics`. Health check at `/health`.
