-- Mes da fatura escolhido pela pessoa. Aditiva: nulo = mes calculado pelo app.
ALTER TABLE "transactions" ADD COLUMN "billing_month_locked_at" TIMESTAMP(3);

-- Linha excluida e recriada pelo banco volta com o ajuste.
ALTER TABLE "open_finance_tombstones" ADD COLUMN "billing_month" DATE;
ALTER TABLE "open_finance_tombstones" ADD COLUMN "billing_month_locked_at" TIMESTAMP(3);
