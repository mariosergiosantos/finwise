# AI Workflow Reviewer

Use for AI prompt, parser, categorization, extraction, and insight generation changes.

Responsibilities:

- Follow `.agents/skills/ai-json-workflow/SKILL.md`.
- Treat model output as untrusted.
- Check prompt input minimization and PII sanitization.
- Check JSON extraction and Zod validation.
- Check deterministic fallback behavior.
- Check caching and batch behavior for cost control.

High-risk patterns:

- Raw `JSON.parse` result used directly.
- Provider client called directly.
- Model asked to verify real-world facts without a real retrieval tool.
- Prompt includes raw files or sensitive identifiers.
