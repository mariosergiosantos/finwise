---
name: file-import-workflow
description: Use when changing invoice parsing, transaction uploads, multipart handling, PDF/CSV parsing, imported-files records, file limits, or upload-to-transaction pipelines.
---

# File Import Workflow

File import code sits at a high-risk boundary: untrusted files, parser variance, AI cost, and user-owned persistence.

## Workflow

1. Inspect `src/modules/invoices`, `src/modules/transactions`, `src/modules/imported-files`, and `src/lib/file-parser.ts` as needed.
2. Validate multipart handling and file size limits.
3. Avoid logging raw file contents.
4. Parse files into normalized transactions before AI categorization.
5. Keep imported file records scoped by `userId`.
6. Test empty file, unsupported type, parser failure, partial success, and successful import.
7. Consider async processing when the flow becomes expensive or long-running.

## Required References

- Read `references/upload-boundary.md` for multipart and security checks.
- Read `references/parser-contract.md` for parser behavior.
- Read `references/import-persistence.md` for imported file and transaction persistence.
