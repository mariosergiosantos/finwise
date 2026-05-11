# Analytics

Analytics checklist:

- Scope every query by `userId`.
- Bound expensive reads by date windows or pagination.
- Keep summary response shapes stable.
- Avoid high-cardinality logs.
- Test empty datasets and partial datasets.
- Prefer category metadata over hardcoded category display names.
