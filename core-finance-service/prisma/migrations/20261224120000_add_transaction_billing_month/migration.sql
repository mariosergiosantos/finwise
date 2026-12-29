-- Mes de competencia da fatura do cartao: dia 1 do mes em que a fatura fecha (nulo = vale transaction_date).
-- Aditiva de proposito, sem preencher o historico aqui: a regra depende do ciclo de cada cartao e vive em
-- TypeScript (src/modules/accounts/card-cycle.ts); as linhas antigas sao preenchidas ao salvar o ciclo do
-- cartao ou pelo script de backfill.
ALTER TABLE "transactions" ADD COLUMN "billing_month" DATE;
CREATE INDEX "transactions_user_id_billing_month_idx" ON "transactions"("user_id", "billing_month");
