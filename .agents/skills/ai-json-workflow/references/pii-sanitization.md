# PII Sanitization

Sanitize before prompts and logs:

- CPF
- CNPJ
- email
- phone
- long account/card-like numbers
- full file contents when only extracted transactions are needed

Prefer placeholders such as `[CPF]`, `[CNPJ]`, `[EMAIL]`, and `[NUM_CONTA]`.

Log counts, providers, durations, and short normalized descriptions. Avoid raw uploads, raw prompts, passwords, JWTs, refresh tokens, and encryption keys.
