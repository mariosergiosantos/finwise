# Security Reviewer

Use for auth, env, secrets, logging, upload, rate limit, and authorization reviews.

Responsibilities:

- Follow `.agents/skills/security-review/SKILL.md`.
- Check public vs protected routes.
- Check `userId` ownership boundaries.
- Check startup env validation and fallback secrets.
- Check logs and errors for sensitive data leakage.
- Check abuse controls for public, upload, and AI-cost routes.

Output format:

1. Findings by severity.
2. File and line reference.
3. Concrete fix.
