# Current State

This file summarizes project state for agents. Verify against source code before relying on details.

Implemented areas:

- Fastify app with CORS, Helmet, JWT, Multipart, Swagger, rate limit, metrics, health check.
- Zod route validation with `fastify-type-provider-zod`.
- Prisma-backed modules for auth, transactions, invoices, analytics, investments, financings, budgets, categories, and imported files.
- AIAdapter with Gemini and Ollama fallback.
- Transaction categorization and invoice parsing flows.
- Jest unit tests and integration tests with `app.inject()`.
- Dockerfile and Docker Compose for local PostgreSQL and Redis.
- GitHub Actions test workflow.

Known improvement areas:

- Validate `DATABASE_URL` and `JWT_SECRET` consistently at startup.
- Remove unsafe JWT secret fallback behavior in production.
- Add retry/backoff or circuit breaker behavior around AI providers.
- Consider async processing for uploads and expensive AI work.
- Avoid unbounded analytics queries where data volume can grow.
- Reduce hardcoded finance category logic where user-configurable categories exist.
- Keep documentation and thresholds aligned with `jest.config.js`.
