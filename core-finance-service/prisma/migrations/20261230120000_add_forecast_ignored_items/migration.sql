-- Itens que a pessoa mandou tirar da previsao de caixa. A previsao em si e calculada na hora.
CREATE TABLE "forecast_ignored_items" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "item_key" VARCHAR(300) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "forecast_ignored_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "forecast_ignored_items_user_id_item_key_key" ON "forecast_ignored_items"("user_id", "item_key");
