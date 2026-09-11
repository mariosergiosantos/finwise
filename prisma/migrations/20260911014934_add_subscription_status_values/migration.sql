-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "subscription_status" ADD VALUE 'PAST_DUE';
ALTER TYPE "subscription_status" ADD VALUE 'CANCELED';
ALTER TYPE "subscription_status" ADD VALUE 'INCOMPLETE';

-- AlterTable
ALTER TABLE "features" ALTER COLUMN "updated_at" DROP DEFAULT;
