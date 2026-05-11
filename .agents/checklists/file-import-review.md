# File Import Review

Use for uploads, parsers, imported files, and transaction import.

- Protected upload routes use JWT.
- Upload endpoints have file size limits and rate limits.
- Parser handles empty, invalid, unsupported, PDF, and CSV inputs.
- Raw file contents are never logged.
- Imported file and transaction records include `userId`.
- Category IDs are resolved against trusted local categories.
- Partial success or atomic failure behavior is explicit and tested.
