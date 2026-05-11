---
name: security-review
description: Use when changing authentication, authorization, environment variables, secrets, uploads, logs, rate limits, error messages, encryption, JWTs, refresh tokens, or user-owned data access.
---

# Security Review

Review the request boundary first: identity, input, data scope, logs, and cost controls.

## Workflow

1. Identify public routes and protected routes.
2. Verify auth hooks and ownership checks.
3. Validate all inputs with Zod.
4. Check env variables and secret handling.
5. Check logs for sensitive data.
6. Check upload limits and accepted formats.
7. Check rate limits on public, auth, upload, and AI-cost endpoints.
8. Add tests for denial paths.

## Required References

- Read `references/auth-env-secrets.md` for auth and configuration changes.
- Read `references/rate-limit.md` for abuse-prone endpoints.
- Read `references/logging-redaction.md` for logs and error handling.
