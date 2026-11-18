-- CreateEnum
CREATE TYPE "investment_type" AS ENUM ('fixed_income', 'variable_income', 'private_pension', 'funds', 'savings', 'crypto', 'others');

-- CreateEnum
CREATE TYPE "investment_status" AS ENUM ('active', 'redeemed', 'matured');

-- CreateEnum
CREATE TYPE "rate_type" AS ENUM ('prefixado', 'posfixado', 'hibrido');

-- CreateEnum
CREATE TYPE "financing_type" AS ENUM ('real_estate', 'vehicle', 'personal', 'education', 'other');

-- CreateEnum
CREATE TYPE "financing_status" AS ENUM ('active', 'paid_off', 'cancelled');

-- CreateTable
CREATE TABLE "investments" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "investment_type" NOT NULL DEFAULT 'fixed_income',
    "institution" TEXT,
    "institution_id" UUID,
    "account_id" UUID,
    "amount" DECIMAL(14,2) NOT NULL,
    "current_value" DECIMAL(14,2),
    "start_date" DATE NOT NULL DEFAULT CURRENT_DATE,
    "end_date" DATE,
    "rate" DECIMAL(8,4),
    "rate_type" "rate_type",
    "status" "investment_status" NOT NULL DEFAULT 'active',
    "description" TEXT,
    "shared_with_family" BOOLEAN NOT NULL DEFAULT false,
    "source" "data_source" NOT NULL DEFAULT 'manual',
    "external_id" TEXT,
    "connection_id" UUID,
    "quantity" DECIMAL(18,6),
    "unit_value" DECIMAL(14,4),
    "issuer" TEXT,
    "last_synced_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "investments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financings" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "financing_type" NOT NULL DEFAULT 'personal',
    "institution" TEXT,
    "institution_id" UUID,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "outstanding_amount" DECIMAL(14,2) NOT NULL,
    "monthly_payment" DECIMAL(14,2) NOT NULL,
    "interest_rate" DECIMAL(8,4),
    "installments_total" INTEGER NOT NULL,
    "installments_paid" INTEGER NOT NULL DEFAULT 0,
    "start_date" DATE NOT NULL DEFAULT CURRENT_DATE,
    "end_date" DATE,
    "status" "financing_status" NOT NULL DEFAULT 'active',
    "description" TEXT,
    "shared_with_family" BOOLEAN NOT NULL DEFAULT false,
    "source" "data_source" NOT NULL DEFAULT 'manual',
    "external_id" TEXT,
    "connection_id" UUID,
    "cet" DECIMAL(8,4),
    "last_synced_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "financings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "investments_external_id_key" ON "investments"("external_id");

-- CreateIndex
CREATE INDEX "investments_user_id_start_date_idx" ON "investments"("user_id", "start_date" DESC);

-- CreateIndex
CREATE INDEX "investments_user_id_status_idx" ON "investments"("user_id", "status");

-- CreateIndex
CREATE INDEX "investments_connection_id_idx" ON "investments"("connection_id");

-- CreateIndex
CREATE INDEX "investments_user_id_institution_id_idx" ON "investments"("user_id", "institution_id");

-- CreateIndex
CREATE INDEX "investments_user_id_account_id_idx" ON "investments"("user_id", "account_id");

-- CreateIndex
CREATE UNIQUE INDEX "financings_external_id_key" ON "financings"("external_id");

-- CreateIndex
CREATE INDEX "financings_user_id_start_date_idx" ON "financings"("user_id", "start_date" DESC);

-- CreateIndex
CREATE INDEX "financings_user_id_status_idx" ON "financings"("user_id", "status");

-- CreateIndex
CREATE INDEX "financings_connection_id_idx" ON "financings"("connection_id");

-- CreateIndex
CREATE INDEX "financings_user_id_institution_id_idx" ON "financings"("user_id", "institution_id");

-- AddForeignKey
ALTER TABLE "investments" ADD CONSTRAINT "investments_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "investments" ADD CONSTRAINT "investments_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financings" ADD CONSTRAINT "financings_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
