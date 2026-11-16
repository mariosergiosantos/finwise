-- Conta de investimentos (core-finance-service) a que o investimento fica atrelado. Sem FK: outro banco.
ALTER TABLE "investments" ADD COLUMN "account_id" UUID;
CREATE INDEX "investments_user_id_account_id_idx" ON "investments"("user_id", "account_id");
