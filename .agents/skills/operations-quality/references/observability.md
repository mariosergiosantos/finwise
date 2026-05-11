# Observability

Health:

- `/health` should verify critical dependencies cheaply.
- Return enough status for operators without leaking secrets.

Metrics:

- Keep `/metrics` available for Prometheus.
- Avoid high-cardinality labels such as raw user IDs, descriptions, or file names.

Logs:

- Use structured Pino logs.
- Preserve correlation ID propagation.
- Log provider, duration, counts, and status codes.
- Do not log secrets, raw files, raw prompts, or tokens.
