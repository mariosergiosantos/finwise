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

-- AlterTable
ALTER TABLE "accounts" ADD COLUMN "institution_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "institutions_user_id_name_key" ON "institutions"("user_id", "name");

-- CreateIndex
CREATE INDEX "institutions_user_id_idx" ON "institutions"("user_id");

-- CreateIndex
CREATE INDEX "accounts_institution_id_idx" ON "accounts"("institution_id");

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: uma instituicao por (usuario, nome) distinto vindo do texto livre antigo.
INSERT INTO "institutions" ("id", "user_id", "name", "sigla", "color", "updated_at")
SELECT
    gen_random_uuid(),
    src."user_id",
    src."name",
    COALESCE(NULLIF(UPPER(LEFT(REGEXP_REPLACE(src."name", '[^[:alnum:]]', '', 'g'), 3)), ''), '?'),
    '#8B5CF6',
    CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT "user_id", LEFT(BTRIM("institution_name"), 100) AS "name"
    FROM "accounts"
    WHERE "institution_name" IS NOT NULL AND BTRIM("institution_name") <> ''
) AS src;

UPDATE "accounts" AS a
SET "institution_id" = i."id"
FROM "institutions" AS i
WHERE a."institution_name" IS NOT NULL
  AND i."user_id" = a."user_id"
  AND i."name" = LEFT(BTRIM(a."institution_name"), 100);
