# Integration Tests

Use `app.inject()` tests when changing:

- route registration
- Zod route schemas
- auth hooks
- rate limits
- multipart upload behavior
- global error handler behavior

Keep integration fixtures small. Mock external data and AI at the boundary unless the test explicitly needs the real integration.
