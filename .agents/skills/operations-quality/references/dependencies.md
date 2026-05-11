# Dependencies

Before adding a dependency:

- Check whether the existing stack already solves the problem.
- Prefer maintained, typed packages with low transitive risk.
- Avoid adding large frameworks for small utilities.
- Add tests around wrapper code, not package internals.
- Update lockfile intentionally.

Security:

- Run `npm audit` when changing dependency surfaces if network access is available.
- Treat audit output as triage, not automatic refactor instruction.
