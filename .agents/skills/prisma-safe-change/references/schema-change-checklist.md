# Schema Change Checklist

- Use UUID string IDs for user-facing models unless the existing model uses another key.
- Map database column names with `@map("snake_case")`.
- Add `@@map("table_name")`.
- Use `Decimal` for money.
- Add indexes for `userId`, dates used for sorting, and foreign keys used in filters.
- Add uniqueness constraints only when the product rule is stable.
- Reflect optionality accurately in TypeScript-facing fields.
