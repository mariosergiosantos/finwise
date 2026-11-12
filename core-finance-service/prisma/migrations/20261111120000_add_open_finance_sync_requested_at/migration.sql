-- Aditiva: coluna nullable, a versao anterior segue lendo o esquema.
ALTER TABLE "open_finance_connections" ADD COLUMN "sync_requested_at" TIMESTAMP(3);
