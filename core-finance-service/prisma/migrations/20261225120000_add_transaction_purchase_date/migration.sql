-- Dia da compra original (parcelas). Aditiva: nulo = vale transaction_date.
ALTER TABLE "transactions" ADD COLUMN "purchase_date" DATE;
