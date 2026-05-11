# Zod Validation For AI Output

Use a schema near the consumer code:

```ts
const aiResultSchema = z.object({
  categoryName: z.string().min(1),
  subCategoryName: z.string().optional(),
  confidence: z.number().min(0).max(1),
});
```

Recommended parse flow:

1. Locate JSON boundaries.
2. `JSON.parse` inside `try/catch`.
3. Validate with `schema.safeParse`.
4. Log a concise warning on failure.
5. Return a conservative fallback.

Do not trust IDs, categories, dates, amounts, or confidence values directly from the model.
Resolve IDs against database-backed allowed values whenever possible.
