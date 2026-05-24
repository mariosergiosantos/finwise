-- AlterTable: adicionar icon e color à tabela categories
ALTER TABLE "categories" ADD COLUMN "icon" VARCHAR(10);
ALTER TABLE "categories" ADD COLUMN "color" VARCHAR(20);

-- CreateTable: visibilidade de categorias de sistema por usuário
CREATE TABLE "user_category_visibility" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_category_visibility_pkey" PRIMARY KEY ("id")
);

-- CreateTable: instituições financeiras do usuário
CREATE TABLE "institutions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "type" VARCHAR(30) NOT NULL,
    "sigla" VARCHAR(3) NOT NULL,
    "color" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "institutions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_category_visibility_user_id_idx" ON "user_category_visibility"("user_id");
CREATE UNIQUE INDEX "user_category_visibility_user_id_category_id_key" ON "user_category_visibility"("user_id", "category_id");

CREATE INDEX "institutions_user_id_idx" ON "institutions"("user_id");
CREATE UNIQUE INDEX "institutions_name_user_id_key" ON "institutions"("name", "user_id");

-- AddForeignKey
ALTER TABLE "user_category_visibility" ADD CONSTRAINT "user_category_visibility_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_category_visibility" ADD CONSTRAINT "user_category_visibility_category_id_fkey"
    FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "institutions" ADD CONSTRAINT "institutions_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
