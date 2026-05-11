# AGENTS.md

Guidance for Codex when working in this backend repository.

Keep this file small. Load task-specific context from `.agents/skills/` only when the task needs it.

## Project Snapshot

Fastify 5 REST API with TypeScript, PostgreSQL via Prisma, Zod validation, Jest tests, and AI features through Gemini with Ollama fallback.

Core paths:

- `src/app.ts` - Fastify app, plugins, global error handler, route registration.
- `src/server.ts` - HTTP bootstrap.
- `src/modules/` - domain modules.
- `src/lib/` - shared infrastructure: Prisma, AI adapter, logger, crypto, schemas, cache, file parser.
- `src/config/env.ts` - startup environment validation.
- `prisma/schema.prisma` - database schema.
- `src/test/mocks/` - shared Jest mocks.

## Commands

```bash
npm run dev              # Start dev server with tsx watch
npm run build            # Compile TypeScript to ./build
npm start                # Run production build

npm test                 # Run module unit tests
npm run test:integration # Run integration tests
npm run test:all         # Run all tests
npm run test:watch       # Watch mode
npm run test:coverage    # Coverage report

npx prisma migrate dev   # Apply development migrations
npx prisma generate      # Regenerate Prisma client after schema changes
npx prisma studio        # Open Prisma Studio
```

Coverage thresholds are defined in `jest.config.js`. Do not duplicate them here.

## Skill Routing

Before editing, choose the smallest relevant skill:

- Backend modules, routes, controllers, schemas, services, endpoint behavior:
  read `.agents/skills/backend-module/SKILL.md`.
- AI prompts, AIAdapter calls, JSON parsing from models, categorization, invoice parsing, insights:
  read `.agents/skills/ai-json-workflow/SKILL.md`.
- Prisma schema, migrations, relations, indexes, Prisma query safety:
  read `.agents/skills/prisma-safe-change/SKILL.md`.
- Auth, authorization, env vars, secrets, uploads, logs, rate limits:
  read `.agents/skills/security-review/SKILL.md`.
- Jest strategy, mocks, integration tests, coverage gaps:
  read `.agents/skills/testing-workflow/SKILL.md`.
- File uploads, invoice parsing, CSV/PDF parsing, imported files, transaction import:
  read `.agents/skills/file-import-workflow/SKILL.md`.
- Financial calculations, analytics, budgets, categories, transaction summaries, investments, financings:
  read `.agents/skills/financial-domain-rules/SKILL.md`.
- CI/CD, Docker, npm scripts, health checks, metrics, operational readiness:
  read `.agents/skills/operations-quality/SKILL.md`.
- Project memory, ADR/RFC notes, roadmap, AGENTS.md, .agents layout, context migration:
  read `.agents/skills/project-governance/SKILL.md`.

Use references inside each skill only when needed. Do not load every reference by default.

## Checklists

Use these short checklists as guardrails:

- Before code changes: `.agents/checklists/pre-implementation.md`.
- Before finishing: `.agents/checklists/pre-commit.md`.
- Endpoint review: `.agents/checklists/api-endpoint-review.md`.
- AI feature review: `.agents/checklists/ai-feature-review.md`.
- File import review: `.agents/checklists/file-import-review.md`.
- Financial domain review: `.agents/checklists/finance-domain-review.md`.
- Operational change review: `.agents/checklists/operational-change-review.md`.
- Context governance review: `.agents/checklists/context-governance-review.md`.

## Specialist Agent Profiles

When delegating or simulating a focused review, use:

- `.agents/agents/backend-implementer.md`
- `.agents/agents/test-engineer.md`
- `.agents/agents/security-reviewer.md`
- `.agents/agents/data-prisma-reviewer.md`
- `.agents/agents/ai-workflow-reviewer.md`
- `.agents/agents/import-workflow-reviewer.md`
- `.agents/agents/finance-domain-reviewer.md`
- `.agents/agents/ops-reviewer.md`
- `.agents/agents/architecture-governance-reviewer.md`

Keep agents focused on their file's responsibility. Avoid broad reviews when a targeted skill or checklist is enough.

## Architecture Rules

Modules live under `src/modules/<domain>/` and usually follow:

```text
<domain>.routes.ts
<domain>.controller.ts
<domain>.schema.ts
<domain>.service.ts
<domain>.controller.test.ts
<domain>.service.test.ts
```

Local conventions:

- Routes declare Fastify hooks, Zod schemas, OpenAPI metadata, and controller handlers.
- Controllers handle HTTP concerns: parse input, get `request.user.sub`, call service or Prisma, send response.
- Services hold reusable or complex business logic and should use `@Logged` when meaningful.
- Shared schemas belong in `src/lib/schemas.ts`.
- All Prisma access uses the singleton from `src/lib/prisma.ts`.
- User-owned data must be scoped by `userId` for reads, updates, and deletes.
- Protected routes use `verifyJWT`.
- AI provider access must go through `aiAdapter.generate`; never call provider clients directly from modules.
- Treat AI JSON as untrusted. Extract defensively and validate before use.

## Testing Rules

- Unit tests use Jest and shared mocks from `src/test/mocks/`.
- Integration tests use Fastify `app.inject()` for route lifecycle, auth hooks, schemas, rate limits, uploads, and global error behavior.
- Mock external AI through `aiAdapter.generate`.
- Add tests for denial paths when changing auth, ownership, validation, uploads, or rate limits.
- Run the narrowest useful test first, then `npm run build` when TypeScript contracts changed.

## Security Rules

- Do not log passwords, JWTs, refresh tokens, encryption keys, raw uploaded files, raw AI prompts, or sensitive account identifiers.
- Validate request input with Zod at the route boundary.
- Validate environment variables in `src/config/env.ts` and keep `.env.example` aligned.
- Public, upload, auth, and AI-cost routes need explicit abuse controls.
- Return concise client errors; keep detailed diagnostics in logs outside production.

## Context Policy

Primary project memory lives in `.agents/project/`.

Do not recreate a `.context/` archive. Procedural guidance belongs in `.agents/skills/`, repeatable reviews in `.agents/checklists/`, specialist prompts in `.agents/agents/`, and durable project state or decisions in `.agents/project/`.

Prefer source code over stale documentation when they conflict. If documentation and code disagree, mention the conflict and use the code as the operational source of truth unless the user asks to update the docs.
