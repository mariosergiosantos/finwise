# Pre-Commit Checklist

Use after code changes.

- Run the narrowest relevant Jest command.
- Run `npm run build` when TypeScript contracts changed.
- Check `git diff --check`.
- Verify no secrets, tokens, raw prompts, or uploaded file contents were logged or committed.
- Verify docs or context files changed only when behavior or workflow changed.
- Summarize changed files and test commands.
