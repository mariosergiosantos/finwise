# CI And Docker

CI checklist:

- Use `npm ci` in GitHub Actions.
- Run build before tests.
- Keep Node matrix aligned with supported runtime.
- Provide dummy test env vars without real secrets.
- Add dependency audit only when failure policy is clear.

Docker checklist:

- Install production dependencies with `--omit=dev` in release stage.
- Avoid copying `.env` into images.
- Expose the app port only.
- Keep Docker Compose for local dependencies, not production secrets.
- Prefer deterministic installs for reproducibility.
