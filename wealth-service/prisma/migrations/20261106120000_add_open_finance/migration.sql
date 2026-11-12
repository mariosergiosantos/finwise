-- CreateEnum
CREATE TYPE "data_source" AS ENUM ('manual', 'open_finance');

-- AlterTable
ALTER TABLE "investments" ADD COLUMN     "connection_id" UUID,
ADD COLUMN     "external_id" TEXT,
ADD COLUMN     "issuer" TEXT,
ADD COLUMN     "last_synced_at" TIMESTAMP(3),
ADD COLUMN     "quantity" DECIMAL(18,6),
ADD COLUMN     "source" "data_source" NOT NULL DEFAULT 'manual',
ADD COLUMN     "unit_value" DECIMAL(14,4);

-- AlterTable
ALTER TABLE "financings" ADD COLUMN     "cet" DECIMAL(8,4),
ADD COLUMN     "connection_id" UUID,
ADD COLUMN     "external_id" TEXT,
ADD COLUMN     "last_synced_at" TIMESTAMP(3),
ADD COLUMN     "source" "data_source" NOT NULL DEFAULT 'manual';

-- CreateIndex
CREATE UNIQUE INDEX "investments_external_id_key" ON "investments"("external_id");

-- CreateIndex
CREATE INDEX "investments_connection_id_idx" ON "investments"("connection_id");

-- CreateIndex
CREATE UNIQUE INDEX "financings_external_id_key" ON "financings"("external_id");

-- CreateIndex
CREATE INDEX "financings_connection_id_idx" ON "financings"("connection_id");

