# Architecture Principles

Use this as the concise architecture reference. Prefer source code when this file and implementation disagree.

Core decisions:

- Runtime: Node.js with TypeScript strict mode.
- HTTP framework: Fastify.
- Validation: Zod with `fastify-type-provider-zod`.
- Persistence: PostgreSQL through Prisma.
- Cache/volatile state: Redis only for cache, session-like state, or background workflow support.
- Architecture style: modular monolith by business domain.
- API style: REST JSON with OpenAPI/Swagger generated from route schemas.
- Observability: Pino structured logs, correlation ID, Prometheus metrics at `/metrics`.
- Security: JWT auth, strict input validation, Helmet headers, no committed secrets.
- AI: Gemini primary with Ollama fallback through `AIAdapter`.

Module boundary:

- Routes are transport declarations.
- Controllers handle HTTP concerns.
- Services hold business rules and external coordination.
- Shared adapters/providers live in `src/lib`.

Deviation rule:

- If a change intentionally breaks these principles, document the reason in an ADR/RFC-style note before implementing broad structural changes.
