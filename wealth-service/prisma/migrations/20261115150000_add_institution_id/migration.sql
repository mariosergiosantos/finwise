-- Vinculo com a instituicao do core-finance-service (sem FK: outro banco). Aditiva; `institution`
-- continua guardando uma copia do nome, que o core atualiza ao renomear.
ALTER TABLE "investments" ADD COLUMN "institution_id" UUID;
ALTER TABLE "financings" ADD COLUMN "institution_id" UUID;
CREATE INDEX "investments_user_id_institution_id_idx" ON "investments"("user_id", "institution_id");
CREATE INDEX "financings_user_id_institution_id_idx" ON "financings"("user_id", "institution_id");
