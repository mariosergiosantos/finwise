UPDATE "budgets"
SET "month" = EXTRACT(MONTH FROM "created_at")::int
WHERE "month" IS NULL;

UPDATE "budgets"
SET "year" = EXTRACT(YEAR FROM "created_at")::int
WHERE "year" IS NULL;

ALTER TABLE "budgets" ALTER COLUMN "month" SET NOT NULL;
ALTER TABLE "budgets" ALTER COLUMN "year" SET NOT NULL;

DROP INDEX IF EXISTS "budgets_user_id_category_id_key";

CREATE UNIQUE INDEX "budgets_user_id_category_id_month_year_key"
ON "budgets"("user_id", "category_id", "month", "year");

CREATE INDEX "budgets_user_id_year_month_idx"
ON "budgets"("user_id", "year", "month");
