-- Visao familiar: flags de compartilhamento por item (migration aditiva, default false).
ALTER TABLE "accounts" ADD COLUMN "shared_with_family" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "budgets" ADD COLUMN "shared_with_family" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "goals" ADD COLUMN "shared_with_family" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "accounts_user_id_shared_with_family_idx" ON "accounts"("user_id", "shared_with_family");
