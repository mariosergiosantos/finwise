# Roadmap And Technical Debt

High priority:

- Secret governance: stronger env validation and production secret handling.
- AI resilience: retry, backoff, timeout, and circuit breaker decisions.
- Async jobs: queue-backed processing for uploads, parsing, and expensive AI tasks.
- Security hardening: ownership checks, logging redaction, rate limits, dependency audit.

Medium priority:

- Database-side aggregation for high-volume analytics reports.
- Dynamic finance rules based on categories instead of hardcoded names.
- API contract consistency across modules.
- Better import status tracking for uploaded files.

Low priority:

- User profile module beyond auth `me`.
- Export endpoints for CSV/PDF.
- Consolidated dashboard endpoint.

Maintenance rule:

- Update this file only when roadmap or technical debt changes materially.
