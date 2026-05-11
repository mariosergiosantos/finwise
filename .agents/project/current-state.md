# Current State

This file summarizes project state for agents. Verify against source code before relying on details.

Implemented areas:

- Fastify app with CORS, Helmet, JWT, Multipart, Swagger, rate limit, metrics, health check.
- Zod route validation with `fastify-type-provider-zod`.
- Prisma-backed modules for auth, transactions, invoices, analytics, investments, financings, budgets, categories, and imported files.
- AIAdapter with Gemini and Ollama fallback.
- Transaction categorization and invoice parsing flows.
- Period-scoped budgets keyed by user, category, month, and year.
- Jest unit tests and integration tests with `app.inject()`.
- Dockerfile and Docker Compose for local PostgreSQL and Redis.
- GitHub Actions test workflow.
- OpenAPI/Swagger at `/docs`, Prometheus metrics at `/metrics`, and health check at `/health`.
- Route-level rate limiting on sensitive public, upload, and AI-cost paths.

Known improvement areas:

- Add retry/backoff or circuit breaker behavior around AI providers.
- Consider async processing for uploads and expensive AI work.
- Prefer database-side aggregation for high-volume analytics reports.
- Reduce hardcoded finance category logic where user-configurable categories exist.
- Keep documentation and thresholds aligned with `jest.config.js`.
