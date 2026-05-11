# Categories And Budgets

Categories:

- System categories have `isSystem: true`.
- User categories have `userId`.
- Custom category changes must be scoped to the owner.
- Subcategories use `parentId`.
- Prefer `ruleType` and `transactionType` over name matching when possible.

Budgets:

- Budgets are user-owned.
- Budget uniqueness is currently by `userId` and `categoryId`.
- Check whether month/year should participate in uniqueness before changing recurring budget behavior.
