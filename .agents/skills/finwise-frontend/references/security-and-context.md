# Security And Context

## Security Boundaries

- Never commit `.env` values or tokens.
- `VITE_API_URL` is public frontend configuration, not a secret.
- The frontend must not bypass backend authorization; all business authorization belongs to the API.
- Be careful with localStorage token handling in `src/lib/api.ts` and `src/hooks/useAuth.tsx`.
- Upload logic must keep `FormData` headers browser-managed; do not set `Content-Type` manually for multipart uploads.

## Agent Context Rules

- `AGENTS.md` is the concise entrypoint for agents.
- This skill stores task-specific project guidance using progressive disclosure.
- `.context/README.md` is an archive notice. Historical `.context` content was migrated into this skill where still useful.
- Do not duplicate large architecture prose in multiple files.
- When project facts drift, update the smallest reference file that owns the fact.

## Context Health

Run:

```powershell
.\scripts\agent-health.cmd
```

Use the output to decide whether documentation or code facts need reconciliation before implementation.
