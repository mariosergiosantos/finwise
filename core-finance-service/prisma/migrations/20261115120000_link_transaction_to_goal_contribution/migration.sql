-- Aporte em meta que tambem move dinheiro entre contas: as transacoes geradas apontam para o aporte.
-- Coluna anulavel + FK com ON DELETE SET NULL + indice: migration aditiva, a versao anterior ignora
-- a coluna. SET NULL de proposito: excluir a META (cascata nos aportes) nao apaga o movimento de
-- conta que de fato aconteceu.
ALTER TABLE "transactions" ADD COLUMN "goal_contribution_id" UUID;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_goal_contribution_id_fkey"
  FOREIGN KEY ("goal_contribution_id") REFERENCES "goal_contributions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "transactions_goal_contribution_id_idx" ON "transactions"("goal_contribution_id");
