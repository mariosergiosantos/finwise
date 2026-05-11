# Logging And Redaction

Allowed log fields:

- `userId`
- `correlationId`
- route and method
- counts
- durations
- provider names
- status codes

Avoid logging:

- passwords
- JWTs
- refresh tokens
- encryption keys
- raw file contents
- full AI prompts
- bank account numbers
- CPF/CNPJ unless masked

Errors returned to clients should be concise. Detailed stack traces stay in server logs outside production.
