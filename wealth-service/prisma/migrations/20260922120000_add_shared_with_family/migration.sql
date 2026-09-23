-- Visao familiar: flags de compartilhamento por item (migration aditiva, default false).
ALTER TABLE "investments" ADD COLUMN "shared_with_family" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "financings" ADD COLUMN "shared_with_family" BOOLEAN NOT NULL DEFAULT false;
