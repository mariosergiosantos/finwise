-- Deteccao de transferencias entre contas proprias. Aditiva: so tipos, colunas anulaveis e tabela nova.
-- CreateEnum
CREATE TYPE "exclusion_reason" AS ENUM ('bill_payment', 'own_transfer', 'investment', 'goal_contribution', 'manual');

-- CreateEnum
CREATE TYPE "transfer_suggestion_kind" AS ENUM ('pair', 'self_pix');

-- CreateEnum
CREATE TYPE "transfer_suggestion_status" AS ENUM ('pending', 'accepted', 'dismissed');

-- AlterTable
ALTER TABLE "accounts" ADD COLUMN     "holder_name" VARCHAR(120);

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "exclusion_reason" "exclusion_reason",
ADD COLUMN     "paired_transaction_id" UUID;

-- CreateTable
CREATE TABLE "transfer_suggestions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "transfer_suggestion_kind" NOT NULL,
    "status" "transfer_suggestion_status" NOT NULL DEFAULT 'pending',
    "expense_id" UUID NOT NULL,
    "income_id" UUID,
    "reason" "exclusion_reason" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "transfer_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transfer_suggestions_user_id_status_idx" ON "transfer_suggestions"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_suggestions_expense_id_income_id_key" ON "transfer_suggestions"("expense_id", "income_id");


-- Pix para si mesmo (income_id nulo): NULL e distinto no Postgres, entao a unicidade vai num indice parcial.
CREATE UNIQUE INDEX "transfer_suggestions_expense_self_pix_key" ON "transfer_suggestions"("expense_id") WHERE "income_id" IS NULL;
