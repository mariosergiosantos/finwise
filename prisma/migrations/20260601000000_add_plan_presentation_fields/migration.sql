-- AlterTable: campos de apresentação do plano exibidos no portal do usuário
ALTER TABLE "plans"
    ADD COLUMN "summary"            TEXT,
    ADD COLUMN "period"             TEXT NOT NULL DEFAULT '/mês',
    ADD COLUMN "cta_label"          TEXT,
    ADD COLUMN "popular"            BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "highlights"         TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "marketing_features" JSONB NOT NULL DEFAULT '[]';
