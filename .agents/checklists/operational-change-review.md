# Operational Change Review

Use for CI, Docker, scripts, metrics, health, and dependencies.

- Build and test commands are aligned between local and CI.
- Runtime env vars are documented and validated.
- Docker image does not include secrets.
- Health checks are cheap and non-sensitive.
- Metrics avoid high-cardinality labels.
- Logs preserve correlation ID and avoid sensitive values.
- Dependency changes are intentional and tested.
