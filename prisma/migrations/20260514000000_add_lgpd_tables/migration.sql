-- AlterTable users: LGPD columns
ALTER TABLE "users"
  ADD COLUMN "terms_accepted_at" TIMESTAMP(3),
  ADD COLUMN "terms_version"     TEXT,
  ADD COLUMN "deleted_at"        TIMESTAMP(3),
  ADD COLUMN "purge_scheduled_at" TIMESTAMP(3);

-- CreateTable user_consents
CREATE TABLE "user_consents" (
    "user_id"           UUID    NOT NULL,
    "cookies_functional" BOOLEAN NOT NULL DEFAULT false,
    "cookies_analytics"  BOOLEAN NOT NULL DEFAULT false,
    "marketing_emails"   BOOLEAN NOT NULL DEFAULT false,
    "ai_processing"      BOOLEAN NOT NULL DEFAULT false,
    "updated_at"        TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_consents_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable consent_log
CREATE TABLE "consent_log" (
    "id"         UUID         NOT NULL DEFAULT gen_random_uuid(),
    "user_id"    UUID         NOT NULL,
    "field"      TEXT         NOT NULL,
    "old_value"  TEXT,
    "new_value"  TEXT,
    "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" TEXT,
    "user_agent" TEXT,

    CONSTRAINT "consent_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable data_export_requests
CREATE TABLE "data_export_requests" (
    "id"           UUID         NOT NULL DEFAULT gen_random_uuid(),
    "user_id"      UUID         NOT NULL,
    "status"       TEXT         NOT NULL DEFAULT 'pending',
    "file_path"    TEXT,
    "download_url" TEXT,
    "expires_at"   TIMESTAMP(3),
    "error"        TEXT,
    "created_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "data_export_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "consent_log_user_id_changed_at_idx"         ON "consent_log"("user_id", "changed_at" DESC);
CREATE INDEX "data_export_requests_user_id_created_at_idx" ON "data_export_requests"("user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "user_consents"       ADD CONSTRAINT "user_consents_user_id_fkey"       FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "consent_log"         ADD CONSTRAINT "consent_log_user_id_fkey"         FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "data_export_requests" ADD CONSTRAINT "data_export_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
