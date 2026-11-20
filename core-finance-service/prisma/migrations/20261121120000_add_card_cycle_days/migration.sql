-- Ciclo do cartao manual: dia de fechamento e de vencimento da fatura (1-31). Colunas novas e
-- anulaveis: migration aditiva; a versao anterior do servico segue lendo a tabela sem elas.
ALTER TABLE "accounts" ADD COLUMN "closing_day" SMALLINT;
ALTER TABLE "accounts" ADD COLUMN "due_day" SMALLINT;
