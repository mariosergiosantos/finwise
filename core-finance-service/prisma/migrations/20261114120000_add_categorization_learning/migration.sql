-- Aditiva (expand): colunas nullable, enum e tabela novos; a versao anterior segue lendo o esquema.
-- CreateEnum
CREATE TYPE "category_source" AS ENUM ('user', 'rule', 'provider', 'ai');

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "category_confidence" DECIMAL(5,4),
ADD COLUMN     "category_source" "category_source",
ADD COLUMN     "merchant_key" VARCHAR(120);

-- CreateTable
CREATE TABLE "categorization_rules" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "merchant_key" VARCHAR(120) NOT NULL,
    "type" "transaction_type" NOT NULL,
    "category_id" UUID NOT NULL,
    "sub_category_id" UUID,
    "hits" INTEGER NOT NULL DEFAULT 0,
    "last_applied_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categorization_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "categorization_rules_user_id_idx" ON "categorization_rules"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "categorization_rules_user_id_merchant_key_type_key" ON "categorization_rules"("user_id", "merchant_key", "type");

-- CreateIndex
CREATE INDEX "transactions_user_id_merchant_key_idx" ON "transactions"("user_id", "merchant_key");

-- CreateIndex
CREATE INDEX "transactions_user_id_category_source_idx" ON "transactions"("user_id", "category_source");

-- AddForeignKey
ALTER TABLE "categorization_rules" ADD CONSTRAINT "categorization_rules_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categorization_rules" ADD CONSTRAINT "categorization_rules_sub_category_id_fkey" FOREIGN KEY ("sub_category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

