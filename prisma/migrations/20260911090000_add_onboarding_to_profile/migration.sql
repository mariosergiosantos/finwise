-- AlterTable
ALTER TABLE "profiles"
    ADD COLUMN "onboarding_steps"         TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "onboarding_completed_at"  TIMESTAMP(3),
    ADD COLUMN "onboarding_dismissed_at"  TIMESTAMP(3);
