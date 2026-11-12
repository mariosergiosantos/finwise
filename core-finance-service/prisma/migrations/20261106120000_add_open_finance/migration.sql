-- CreateEnum
CREATE TYPE "data_source" AS ENUM ('manual', 'open_finance');

-- CreateEnum
CREATE TYPE "open_finance_connection_status" AS ENUM ('connecting', 'active', 'needs_reconnect', 'error', 'paused', 'revoked');

-- CreateEnum
CREATE TYPE "open_finance_event_status" AS ENUM ('pending', 'processing', 'processed', 'failed');

-- AlterTable
ALTER TABLE "institutions" ADD COLUMN     "connector_id" INTEGER;

-- AlterTable
ALTER TABLE "accounts" ADD COLUMN     "available_credit_limit" DECIMAL(12,2),
ADD COLUMN     "close_date" DATE,
ADD COLUMN     "connection_id" UUID,
ADD COLUMN     "credit_limit" DECIMAL(12,2),
ADD COLUMN     "due_date" DATE,
ADD COLUMN     "external_id" TEXT,
ADD COLUMN     "last_four" VARCHAR(4),
ADD COLUMN     "provider_balance" DECIMAL(12,2),
ADD COLUMN     "provider_balance_at" TIMESTAMP(3),
ADD COLUMN     "source" "data_source" NOT NULL DEFAULT 'manual';

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "bill_id" UUID,
ADD COLUMN     "category_locked_at" TIMESTAMP(3),
ADD COLUMN     "excluded_from_totals" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "external_id" TEXT,
ADD COLUMN     "external_provider_id" TEXT,
ADD COLUMN     "fingerprint" VARCHAR(64),
ADD COLUMN     "installment_number" INTEGER,
ADD COLUMN     "installments_total" INTEGER,
ADD COLUMN     "source" "data_source" NOT NULL DEFAULT 'manual';

-- CreateTable
CREATE TABLE "open_finance_connections" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "item_id" TEXT NOT NULL,
    "connector_id" INTEGER NOT NULL,
    "connector_name" VARCHAR(100) NOT NULL,
    "institution_id" UUID,
    "status" "open_finance_connection_status" NOT NULL DEFAULT 'connecting',
    "last_error_code" VARCHAR(64),
    "consent_expires_at" TIMESTAMP(3),
    "last_synced_at" TIMESTAMP(3),
    "paused_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "open_finance_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "open_finance_webhook_events" (
    "id" UUID NOT NULL,
    "event_id" TEXT NOT NULL,
    "event" VARCHAR(64) NOT NULL,
    "item_id" TEXT,
    "payload" JSONB NOT NULL,
    "status" "open_finance_event_status" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "open_finance_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "open_finance_tombstones" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "provider_id" TEXT,
    "fingerprint" VARCHAR(64),
    "category_id" UUID,
    "sub_category_id" UUID,
    "category_locked_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "open_finance_tombstones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_card_bills" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "due_date" DATE NOT NULL,
    "total_amount" DECIMAL(12,2) NOT NULL,
    "minimum_payment" DECIMAL(12,2),
    "finance_charges" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "credit_card_bills_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "open_finance_connections_item_id_key" ON "open_finance_connections"("item_id");

-- CreateIndex
CREATE INDEX "open_finance_connections_user_id_idx" ON "open_finance_connections"("user_id");

-- CreateIndex
CREATE INDEX "open_finance_connections_status_last_synced_at_idx" ON "open_finance_connections"("status", "last_synced_at");

-- CreateIndex
CREATE UNIQUE INDEX "open_finance_webhook_events_event_id_key" ON "open_finance_webhook_events"("event_id");

-- CreateIndex
CREATE INDEX "open_finance_webhook_events_status_next_attempt_at_idx" ON "open_finance_webhook_events"("status", "next_attempt_at");

-- CreateIndex
CREATE INDEX "open_finance_tombstones_account_id_provider_id_idx" ON "open_finance_tombstones"("account_id", "provider_id");

-- CreateIndex
CREATE INDEX "open_finance_tombstones_account_id_fingerprint_idx" ON "open_finance_tombstones"("account_id", "fingerprint");

-- CreateIndex
CREATE INDEX "open_finance_tombstones_deleted_at_idx" ON "open_finance_tombstones"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "credit_card_bills_external_id_key" ON "credit_card_bills"("external_id");

-- CreateIndex
CREATE INDEX "credit_card_bills_user_id_due_date_idx" ON "credit_card_bills"("user_id", "due_date" DESC);

-- CreateIndex
CREATE INDEX "credit_card_bills_account_id_due_date_idx" ON "credit_card_bills"("account_id", "due_date" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "accounts_external_id_key" ON "accounts"("external_id");

-- CreateIndex
CREATE INDEX "accounts_connection_id_idx" ON "accounts"("connection_id");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_external_id_key" ON "transactions"("external_id");

-- CreateIndex
CREATE INDEX "transactions_account_id_external_provider_id_idx" ON "transactions"("account_id", "external_provider_id");

-- CreateIndex
CREATE INDEX "transactions_account_id_fingerprint_idx" ON "transactions"("account_id", "fingerprint");

-- CreateIndex
CREATE INDEX "transactions_bill_id_idx" ON "transactions"("bill_id");

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "open_finance_connections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "credit_card_bills"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "open_finance_connections" ADD CONSTRAINT "open_finance_connections_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "open_finance_tombstones" ADD CONSTRAINT "open_finance_tombstones_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_card_bills" ADD CONSTRAINT "credit_card_bills_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

