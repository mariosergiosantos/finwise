---
name: ai-json-workflow
description: Use when implementing or reviewing AI features, prompts, AIAdapter calls, JSON parsing from model output, categorization, invoice parsing, analytics insights, or PII handling in AI flows.
---

# AI JSON Workflow

All AI calls go through `aiAdapter.generate`. Treat model output as untrusted input.

## Workflow

1. Sanitize sensitive user data before adding it to a prompt.
2. Ask for one exact JSON shape.
3. Call `aiAdapter.generate(prompt, { format: 'json' })` when expecting JSON.
4. Extract the JSON object or array defensively.
5. Validate parsed data with Zod before using or persisting it.
6. Provide deterministic fallback behavior for provider failure, invalid JSON, and low confidence.
7. Test success, provider failure, invalid JSON, and boundary confidence.

## Required References

- Read `references/prompt-contracts.md` when changing prompts.
- Read `references/zod-validation.md` when parsing model output.
- Read `references/pii-sanitization.md` when prompts include user, transaction, file, or account data.
