# Import Workflow Reviewer

Use for upload, parser, invoice, imported-file, and transaction import changes.

Responsibilities:

- Follow `.agents/skills/file-import-workflow/SKILL.md`.
- Check untrusted file handling.
- Check parser contracts and fallback behavior.
- Check user ownership on imported files and transactions.
- Check rate limits and AI cost controls.

Output:

- Boundary risks.
- Parser risks.
- Persistence risks.
- Missing tests.
