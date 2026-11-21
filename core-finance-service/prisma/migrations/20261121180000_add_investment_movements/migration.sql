-- Movimentos de investimento (aporte, resgate, rendimento, perda). Aditiva: tabela nova e coluna
-- nullable em transactions; nada existente muda, entao o rollback da imagem continua valido.

-- CreateEnum
CREATE TYPE "investment_movement_kind" AS ENUM ('contribution', 'withdrawal', 'yield', 'loss');

-- CreateTable
CREATE TABLE "investment_movements" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "investment_id" UUID NOT NULL,
    "kind" "investment_movement_kind" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "cost_delta" DECIMAL(14,2) NOT NULL,
    "value_delta" DECIMAL(14,2) NOT NULL,
    "occurred_at" DATE NOT NULL DEFAULT CURRENT_DATE,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "investment_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "investment_movements_investment_id_occurred_at_idx" ON "investment_movements"("investment_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "investment_movements_user_id_idx" ON "investment_movements"("user_id");

-- AddForeignKey
ALTER TABLE "investment_movements" ADD CONSTRAINT "investment_movements_investment_id_fkey"
  FOREIGN KEY ("investment_id") REFERENCES "investments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN "investment_movement_id" UUID;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_investment_movement_id_fkey"
  FOREIGN KEY ("investment_movement_id") REFERENCES "investment_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "transactions_investment_movement_id_idx" ON "transactions"("investment_movement_id");
