-- LANCAMENTO passa a guardar data E hora. A hora e o relogio de parede do Brasil (UTC-3) nos
-- componentes UTC do timestamp (mesma convencao das datas de calendario: 30/04 21:26 -> 2026-04-30 21:26 UTC).
-- Dados existentes: o dia fica igual e a hora vira a hora local do created_at, que e o horario que a
-- tela ja mostrava para eles (Brasil sem horario de verao desde 2019, UTC-3 o ano todo).
ALTER TABLE "transactions" ALTER COLUMN "transaction_date" DROP DEFAULT;
ALTER TABLE "transactions"
  ALTER COLUMN "transaction_date" TYPE TIMESTAMP(3) USING "transaction_date"::timestamp;
UPDATE "transactions"
  SET "transaction_date" = "transaction_date" + ("created_at" - interval '3 hours')::time;
ALTER TABLE "transactions" ALTER COLUMN "transaction_date" SET DEFAULT CURRENT_DATE;
