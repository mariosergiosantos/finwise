-- Evolucao do patrimonio: valor de cada item no fim de cada mes. Aditiva (tabela nova): a versao
-- anterior do servico ignora a tabela, entao o rollback da imagem continua valido.

-- CreateTable
CREATE TABLE "net_worth_snapshots" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "account_id" UUID,
    "investment_id" UUID,
    "financing_id" UUID,
    "captured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "net_worth_snapshots_pkey" PRIMARY KEY ("id"),
    -- Cada linha e de exatamente um item.
    CONSTRAINT "net_worth_snapshots_one_item_check" CHECK (num_nonnulls("account_id", "investment_id", "financing_id") = 1)
);

-- CreateIndex
CREATE UNIQUE INDEX "net_worth_snapshots_account_id_month_key" ON "net_worth_snapshots"("account_id", "month");

-- CreateIndex
CREATE UNIQUE INDEX "net_worth_snapshots_investment_id_month_key" ON "net_worth_snapshots"("investment_id", "month");

-- CreateIndex
CREATE UNIQUE INDEX "net_worth_snapshots_financing_id_month_key" ON "net_worth_snapshots"("financing_id", "month");

-- CreateIndex
CREATE INDEX "net_worth_snapshots_user_id_month_idx" ON "net_worth_snapshots"("user_id", "month");

-- AddForeignKey
ALTER TABLE "net_worth_snapshots" ADD CONSTRAINT "net_worth_snapshots_account_id_fkey"
  FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "net_worth_snapshots" ADD CONSTRAINT "net_worth_snapshots_investment_id_fkey"
  FOREIGN KEY ("investment_id") REFERENCES "investments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "net_worth_snapshots" ADD CONSTRAINT "net_worth_snapshots_financing_id_fkey"
  FOREIGN KEY ("financing_id") REFERENCES "financings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
