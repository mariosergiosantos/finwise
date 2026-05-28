CREATE TABLE "transaction_cache" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "transaction_hash" VARCHAR(64) NOT NULL,
    "description" VARCHAR(255) NOT NULL,
    "category" VARCHAR(100) NOT NULL,
    "sub_category" VARCHAR(100),
    "confidence" DECIMAL(5,4) NOT NULL,
    "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "transaction_cache_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "transaction_cache_transaction_hash_key" ON "transaction_cache"("transaction_hash");
CREATE INDEX "transaction_cache_transaction_hash_idx" ON "transaction_cache"("transaction_hash");
CREATE INDEX "transaction_cache_last_used_at_idx" ON "transaction_cache"("last_used_at");

CREATE TABLE "company_intelligence" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "raw_description" VARCHAR(255) NOT NULL,
    "company_name" VARCHAR(255),
    "cnpj" VARCHAR(18),
    "cnae" VARCHAR(100),
    "category" VARCHAR(100) NOT NULL,
    "sub_category" VARCHAR(100),
    "confidence" DECIMAL(5,4) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "company_intelligence_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "company_intelligence_raw_description_key" ON "company_intelligence"("raw_description");
CREATE INDEX "company_intelligence_raw_description_idx" ON "company_intelligence"("raw_description");

CREATE TABLE "ai_insights" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "payload" JSONB NOT NULL,
    "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),
    CONSTRAINT "ai_insights_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_insights_user_id_type_idx" ON "ai_insights"("user_id", "type");
CREATE INDEX "ai_insights_generated_at_idx" ON "ai_insights"("generated_at");
