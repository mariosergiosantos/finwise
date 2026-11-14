-- Transferencia entre contas proprias: as duas pontas compartilham o transfer_group_id.
-- Coluna nova e anulavel + indice: migration aditiva, a versao anterior ignora a coluna.
ALTER TABLE "transactions" ADD COLUMN "transfer_group_id" UUID;
CREATE INDEX "transactions_transfer_group_id_idx" ON "transactions"("transfer_group_id");
