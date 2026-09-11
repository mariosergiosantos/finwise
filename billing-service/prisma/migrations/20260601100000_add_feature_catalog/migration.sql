-- Enum de tipo de feature
CREATE TYPE "FeatureType" AS ENUM ('BOOLEAN', 'LIMIT');

-- Catálogo mestre de features
CREATE TABLE "features" (
    "id"          UUID NOT NULL,
    "key"         TEXT NOT NULL,
    "label"       TEXT NOT NULL,
    "description" TEXT,
    "type"        "FeatureType" NOT NULL DEFAULT 'BOOLEAN',
    "unit"        TEXT,
    "sort_order"  INTEGER NOT NULL DEFAULT 0,
    "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "features_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "features_key_key" ON "features"("key");

-- Semear o catálogo a partir das 6 keys atuais (UUIDs fixos para backfill determinístico)
INSERT INTO "features" ("id","key","label","description","type","unit","sort_order") VALUES
  ('f0000000-0000-4000-8000-000000000001','transactions_per_month','Transações por mês',NULL,'LIMIT','transações/mês',1),
  ('f0000000-0000-4000-8000-000000000002','budgets_active','Orçamentos ativos',NULL,'LIMIT','orçamentos',2),
  ('f0000000-0000-4000-8000-000000000003','ai_categorization','Categorização e insights com IA',NULL,'BOOLEAN',NULL,3),
  ('f0000000-0000-4000-8000-000000000004','invoice_parsing','Importação de PDF/CSV',NULL,'BOOLEAN',NULL,4),
  ('f0000000-0000-4000-8000-000000000005','advanced_analytics','Análises avançadas (50-30-20)',NULL,'BOOLEAN',NULL,5),
  ('f0000000-0000-4000-8000-000000000006','family_members','Membros da família',NULL,'LIMIT','membros',6);

-- Adicionar feature_id (nullable temporário para backfill)
ALTER TABLE "plan_features" ADD COLUMN "feature_id" UUID;

-- Backfill: ligar plan_features.feature_key → features.id
UPDATE "plan_features" pf
SET "feature_id" = f."id"
FROM "features" f
WHERE f."key" = pf."feature_key";

-- Remover linhas órfãs (feature_key que não existe no catálogo — não deveria haver)
DELETE FROM "plan_features" WHERE "feature_id" IS NULL;

-- Remover índices/constraints antigos da feature_key
DROP INDEX IF EXISTS "plan_features_feature_key_idx";
ALTER TABLE "plan_features" DROP CONSTRAINT IF EXISTS "plan_features_plan_id_feature_key_key";

-- Tornar feature_id obrigatório
ALTER TABLE "plan_features" ALTER COLUMN "feature_id" SET NOT NULL;

-- Remover coluna antiga
ALTER TABLE "plan_features" DROP COLUMN "feature_key";

-- Novos índices/constraints
CREATE UNIQUE INDEX "plan_features_plan_id_feature_id_key" ON "plan_features"("plan_id","feature_id");
CREATE INDEX "plan_features_feature_id_idx" ON "plan_features"("feature_id");

-- FK para o catálogo
ALTER TABLE "plan_features" ADD CONSTRAINT "plan_features_feature_id_fkey"
  FOREIGN KEY ("feature_id") REFERENCES "features"("id") ON DELETE CASCADE ON UPDATE CASCADE;
