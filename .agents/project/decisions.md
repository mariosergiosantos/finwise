# Architecture Decisions

Keep this file short. It captures durable decisions that are not obvious from source code.

Accepted decisions:

- Backend style: modular monolith. Extract services only when product or scale pressure justifies it.
- Transport: REST JSON over Fastify, documented through OpenAPI/Swagger from Zod route schemas.
- Validation: Zod at route boundaries and explicit parsing in controllers/services when called outside Fastify lifecycle.
- Persistence: PostgreSQL through Prisma. User-owned data must be scoped by `userId`.
- Money: use Prisma `Decimal` in persistence and convert explicitly at API boundaries.
- Auth: backend-issued JWT access tokens and hashed refresh tokens.
- AI: route every model call through `AIAdapter`; Gemini is primary and Ollama is fallback.
- Observability: Pino structured logs, correlation IDs, `/health`, and `/metrics`.
- Long-running work: uploads, parsing, and expensive AI flows should move toward queue-backed async processing.

Decision hygiene:

- Prefer updating the relevant skill/checklist when the decision is procedural.
- Prefer updating `roadmap.md` when the decision creates pending technical debt.
- Source code is operational truth when documentation is stale.
