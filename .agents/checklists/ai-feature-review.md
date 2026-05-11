# AI Feature Review

Use when adding or changing an AI-powered flow.

- Prompt contains only sanitized necessary input.
- Provider is accessed through `aiAdapter.generate`.
- JSON output has one explicit schema.
- Parsed output is validated with Zod.
- IDs and categories are resolved against trusted local data.
- Failure returns a conservative fallback.
- Tests cover valid JSON, invalid JSON, provider failure, and low confidence.
- Logs include provider, duration, counts, and concise context only.
