-- AlterTable: adiciona coluna nullable para permitir backfill antes de torná-la obrigatória
ALTER TABLE "transactions" ADD COLUMN "billing_date" DATE;

-- Backfill: registros importados usam o mês de referência da fatura
UPDATE "transactions" t
SET billing_date = MAKE_DATE(f.reference_year, f.reference_month, 1)
FROM "imported_files" f
WHERE t.imported_file_id = f.id
  AND f.reference_year  IS NOT NULL
  AND f.reference_month IS NOT NULL
  AND t.billing_date    IS NULL;

-- Fallback: demais registros usam a própria data da transação
UPDATE "transactions"
SET billing_date = transaction_date
WHERE billing_date IS NULL;

-- Tornar obrigatória com default para novos registros
ALTER TABLE "transactions" ALTER COLUMN "billing_date" SET NOT NULL;
ALTER TABLE "transactions" ALTER COLUMN "billing_date" SET DEFAULT CURRENT_DATE;

-- CreateIndex
CREATE INDEX "transactions_user_id_billing_date_idx" ON "transactions"("user_id", "billing_date" DESC);
