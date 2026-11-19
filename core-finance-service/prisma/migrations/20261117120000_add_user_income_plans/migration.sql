-- Plano de divisao da renda por usuario (tela de Analise). Aditiva: sem linha, vale 50-30-20.
CREATE TABLE "user_income_plans" (
    "user_id" UUID NOT NULL,
    "essential_pct" SMALLINT NOT NULL,
    "lifestyle_pct" SMALLINT NOT NULL,
    "future_pct" SMALLINT NOT NULL,
    "preset" VARCHAR(20),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_income_plans_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "user_income_plans_sum_check" CHECK ("essential_pct" + "lifestyle_pct" + "future_pct" = 100)
);
