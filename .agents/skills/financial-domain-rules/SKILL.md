---
name: financial-domain-rules
description: Use when changing financial calculations, analytics, budgets, categories, transaction amounts, summaries, dashboard stats, 50-30-20 rules, investments, financings, or money/date behavior.
---

# Financial Domain Rules

Financial behavior must be explicit about money units, date windows, and category semantics.

## Workflow

1. Identify whether values are stored in reais/Decimal or converted for API output.
2. Confirm date field semantics: transaction date, billing date, start date, end date, month/year filters.
3. Avoid hardcoded categories when category IDs or rule types can represent the rule.
4. Bound analytics queries by user and date window.
5. Test edge cases: zero values, empty periods, income vs expense, month boundaries, paid-off financing, redeemed investments.

## Required References

- Read `references/money-and-dates.md` for amount/date behavior.
- Read `references/categories-budgets.md` for category and budget rules.
- Read `references/analytics.md` for analytics query and summary behavior.
