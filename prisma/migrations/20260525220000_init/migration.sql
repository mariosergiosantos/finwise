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
CREATE TABLE "institutions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "sigla" VARCHAR(3) NOT NULL,
    "color" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "institutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "institution_products" (
    "id" UUID NOT NULL,
    "institution_id" UUID NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "nickname" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "institution_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "investments" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "investment_type" NOT NULL DEFAULT 'fixed_income',
    "institution" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "current_value" DECIMAL(14,2),
    "start_date" DATE NOT NULL DEFAULT CURRENT_DATE,
    "end_date" DATE,
    "rate" DECIMAL(8,4),
    "rate_type" "rate_type",
    "status" "investment_status" NOT NULL DEFAULT 'active',
    "description" TEXT,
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
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "financings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "institutions_user_id_idx" ON "institutions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "institutions_name_user_id_key" ON "institutions"("name", "user_id");

-- CreateIndex
CREATE INDEX "institution_products_institution_id_idx" ON "institution_products"("institution_id");

-- CreateIndex
CREATE INDEX "investments_user_id_start_date_idx" ON "investments"("user_id", "start_date" DESC);

-- CreateIndex
CREATE INDEX "investments_user_id_status_idx" ON "investments"("user_id", "status");

-- CreateIndex
CREATE INDEX "financings_user_id_start_date_idx" ON "financings"("user_id", "start_date" DESC);

-- CreateIndex
CREATE INDEX "financings_user_id_status_idx" ON "financings"("user_id", "status");

-- AddForeignKey
ALTER TABLE "institution_products" ADD CONSTRAINT "institution_products_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
