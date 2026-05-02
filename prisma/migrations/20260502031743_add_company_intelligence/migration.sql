-- CreateTable
CREATE TABLE "company_intelligence" (
    "id" UUID NOT NULL,
    "raw_description" TEXT NOT NULL,
    "company_name" TEXT,
    "cnpj" TEXT,
    "cnae" TEXT,
    "category" TEXT NOT NULL,
    "sub_category" TEXT,
    "confidence" DECIMAL(3,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_intelligence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "company_intelligence_raw_description_key" ON "company_intelligence"("raw_description");

-- CreateIndex
CREATE INDEX "company_intelligence_raw_description_idx" ON "company_intelligence"("raw_description");
