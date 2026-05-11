---
name: testing-workflow
description: Use when adding, fixing, selecting, or reviewing Jest tests, integration tests, mocks, coverage gaps, or validation strategy in this backend.
---

# Testing Workflow

Pick tests based on the behavior boundary, not file count.

## Workflow

1. Identify the changed behavior.
2. Choose unit, integration, or both.
3. Reuse shared mocks.
4. Assert observable behavior and critical internal contracts.
5. Cover the highest-risk failure path.
6. Run the narrowest useful command.

## Required References

- Read `references/unit-tests.md` for controller, service, and lib tests.
- Read `references/integration-tests.md` for Fastify lifecycle tests.
- Read `references/mocks.md` for mock conventions.
