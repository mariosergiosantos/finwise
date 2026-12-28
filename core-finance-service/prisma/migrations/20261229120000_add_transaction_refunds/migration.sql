-- Estorno de compra e devolucao de Pix abatidos do lancamento original.
-- O valor que conta nos totais e `amount - offset_amount`, dos dois lados; o saldo segue no valor cheio.
ALTER TABLE "transactions"
  ADD COLUMN "offset_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "refund_locked_at" TIMESTAMP(3);

-- A linha que o banco apaga e recria com outro id herda a decisao da pessoa, como ja acontece com a categoria.
ALTER TABLE "open_finance_tombstones" ADD COLUMN "refund_locked_at" TIMESTAMP(3);

CREATE TABLE "transaction_refunds" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "refund_id" UUID NOT NULL,
  "original_id" UUID NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "transaction_refunds_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "transaction_refunds_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "transaction_refunds_distinct_check" CHECK ("refund_id" <> "original_id")
);

CREATE UNIQUE INDEX "transaction_refunds_refund_id_original_id_key" ON "transaction_refunds"("refund_id", "original_id");
CREATE INDEX "transaction_refunds_original_id_idx" ON "transaction_refunds"("original_id");
CREATE INDEX "transaction_refunds_user_id_idx" ON "transaction_refunds"("user_id");

ALTER TABLE "transaction_refunds" ADD CONSTRAINT "transaction_refunds_refund_id_fkey"
  FOREIGN KEY ("refund_id") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "transaction_refunds" ADD CONSTRAINT "transaction_refunds_original_id_fkey"
  FOREIGN KEY ("original_id") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- `offset_amount` e derivado dos vinculos e so estes triggers escrevem nele. Transacoes somem por muitos
-- caminhos (exclusao, arquivo importado em cascata, sync, desconexao do banco, LGPD): no banco, nenhum esquece.
CREATE FUNCTION "transaction_refunds_apply_offset"() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE "transactions" SET "offset_amount" = "offset_amount" + NEW."amount"
      WHERE "id" IN (NEW."refund_id", NEW."original_id");
  ELSE
    UPDATE "transactions" SET "offset_amount" = "offset_amount" - OLD."amount"
      WHERE "id" IN (OLD."refund_id", OLD."original_id");
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "transaction_refunds_offset"
  AFTER INSERT OR DELETE ON "transaction_refunds"
  FOR EACH ROW EXECUTE FUNCTION "transaction_refunds_apply_offset"();

-- Lancamento que mudou de sentido, saiu dos totais ou ficou menor que o abatido: o vinculo nao vale mais.
CREATE FUNCTION "transactions_drop_invalid_refunds"() RETURNS TRIGGER AS $$
BEGIN
  DELETE FROM "transaction_refunds" WHERE "refund_id" = NEW."id" OR "original_id" = NEW."id";
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "transactions_refund_validity"
  AFTER UPDATE OF "amount", "type", "excluded_from_totals" ON "transactions"
  FOR EACH ROW
  WHEN (NEW."offset_amount" > 0 AND (
    NEW."type" IS DISTINCT FROM OLD."type" OR NEW."excluded_from_totals" OR NEW."amount" < NEW."offset_amount"
  ))
  EXECUTE FUNCTION "transactions_drop_invalid_refunds"();
