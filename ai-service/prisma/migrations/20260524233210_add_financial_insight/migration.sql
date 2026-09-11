CREATE TABLE "financial_insights" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "description" VARCHAR(240) NOT NULL,
    "savings_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "type" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_insights_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "financial_insights_user_id_idx" ON "financial_insights"("user_id");
