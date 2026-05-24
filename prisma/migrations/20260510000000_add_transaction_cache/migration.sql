-- CreateTable
CREATE TABLE "transaction_cache" (
    "id" SERIAL NOT NULL,
    "transaction_hash" VARCHAR(64) NOT NULL,
    "description" VARCHAR(255) NOT NULL,
    "category" VARCHAR(100) NOT NULL,
    "sub_category" VARCHAR(100),
    "confidence" DECIMAL(3,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transaction_cache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "transaction_cache_transaction_hash_key" ON "transaction_cache"("transaction_hash");

-- CreateIndex
CREATE INDEX "transaction_cache_transaction_hash_idx" ON "transaction_cache"("transaction_hash");

-- CreateIndex
CREATE INDEX "transaction_cache_last_used_at_idx" ON "transaction_cache"("last_used_at");
