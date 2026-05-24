-- Add transaction_type column to categories table
-- Reuses the existing "transaction_type" enum (income | expense)

ALTER TABLE "categories"
  ADD COLUMN "transaction_type" "transaction_type";

-- Receitas (parent + subcategories) → income
UPDATE "categories"
SET "transaction_type" = 'income'
WHERE id IN (
  'a1000000-0000-4000-8000-000000000009',
  'b1000000-0000-4000-8000-000000000040',
  'b1000000-0000-4000-8000-000000000041',
  'b1000000-0000-4000-8000-000000000042',
  'b1000000-0000-4000-8000-000000000043'
);

-- All other system categories → expense
UPDATE "categories"
SET "transaction_type" = 'expense'
WHERE "transaction_type" IS NULL AND "is_system" = TRUE;
