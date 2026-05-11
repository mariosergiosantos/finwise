# Import Persistence

Imported file records:

- Always include `userId`.
- Track original filename, file type, status, count, bank, amount, and reference period when available.
- Keep status transitions explicit if async processing is introduced.

Transactions:

- Persist with `userId`.
- Link to `importedFileId` when created from an upload.
- Resolve category IDs against trusted category records.
- Continue or fail atomically according to the product decision; test partial-success behavior if retained.
