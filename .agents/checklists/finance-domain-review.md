# Finance Domain Review

Use for analytics, budgets, categories, investments, financings, and summaries.

- Amount units are explicit.
- Decimal precision is preserved.
- Date windows are clear and tested.
- Queries are scoped by `userId`.
- Expensive analytics reads are bounded.
- Empty dataset behavior is tested.
- Category logic avoids brittle display-name matching when metadata exists.
