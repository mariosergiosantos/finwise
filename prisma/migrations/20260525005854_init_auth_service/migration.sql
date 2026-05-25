-- AlterTable
ALTER TABLE "consent_log" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "data_export_requests" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "profiles" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "refresh_tokens" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "users" ALTER COLUMN "id" DROP DEFAULT;
