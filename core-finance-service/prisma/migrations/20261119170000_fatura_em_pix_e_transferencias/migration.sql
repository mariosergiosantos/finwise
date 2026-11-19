-- "Pagamento de fatura do cartão" sai de "Financeiro" e fica em "PIX e Transferências" (aditiva e idempotente).
--
-- Em "Financeiro" a sub herdava o rule_type FINANCIAL_GOALS (fatia Futuro do plano da renda) e so
-- aceitava despesa. Em "PIX e Transferências" (sem tipo e sem rule_type) a sub nao pertence a nenhuma
-- fatia e aceita os dois lados: o debito na conta (despesa) e o credito no cartao (receita).
DO $$
DECLARE
    v_pix        UUID;
    v_fin        UUID;
    v_old_fatura UUID;
    v_fatura     UUID;
    v_transf     UUID;
BEGIN
    SELECT "id" INTO v_pix FROM "categories" WHERE "name" = 'PIX e Transferências' AND "parent_id" IS NULL AND "is_system" LIMIT 1;
    IF v_pix IS NULL THEN
        RETURN;
    END IF;
    SELECT "id" INTO v_fin FROM "categories" WHERE "name" = 'Financeiro' AND "parent_id" IS NULL AND "is_system" LIMIT 1;
    SELECT "id" INTO v_old_fatura FROM "categories" WHERE "name" = 'Pagamento de fatura do cartão' AND "parent_id" = v_fin AND "is_system" LIMIT 1;
    SELECT "id" INTO v_fatura FROM "categories" WHERE "name" = 'Pagamento de fatura do cartão' AND "parent_id" = v_pix AND "is_system" LIMIT 1;
    SELECT "id" INTO v_transf FROM "categories" WHERE "name" = 'Transferência entre contas' AND "parent_id" = v_pix AND "is_system" LIMIT 1;

    IF v_old_fatura IS NOT NULL AND v_fatura IS NULL THEN
        -- Move a propria linha: todas as referencias por sub_category_id continuam validas.
        UPDATE "categories" SET "parent_id" = v_pix, "transaction_type" = NULL, "rule_type" = NULL, "updated_at" = NOW() WHERE "id" = v_old_fatura;
        v_fatura := v_old_fatura;
    ELSIF v_old_fatura IS NOT NULL THEN
        -- As duas existem (nao deveria ocorrer): junta na que ja esta em PIX e Transferências.
        UPDATE "transactions" SET "sub_category_id" = v_fatura WHERE "sub_category_id" = v_old_fatura;
        UPDATE "categorization_rules" SET "sub_category_id" = v_fatura WHERE "sub_category_id" = v_old_fatura;
        UPDATE "recurring_transactions" SET "sub_category_id" = v_fatura WHERE "sub_category_id" = v_old_fatura;
        UPDATE "open_finance_tombstones" SET "sub_category_id" = v_fatura WHERE "sub_category_id" = v_old_fatura;
        DELETE FROM "user_category_visibility" WHERE "category_id" = v_old_fatura;
        DELETE FROM "categories" WHERE "id" = v_old_fatura;
    ELSIF v_fatura IS NULL THEN
        INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at")
        VALUES (gen_random_uuid(), 'Pagamento de fatura do cartão', v_pix, NULL, NULL, TRUE, NOW(), NOW())
        RETURNING "id" INTO v_fatura;
    END IF;

    -- O pai das linhas que apontam para a sub passa a ser "PIX e Transferências".
    UPDATE "transactions" SET "category_id" = v_pix WHERE "sub_category_id" = v_fatura AND "category_id" IS DISTINCT FROM v_pix;
    UPDATE "categorization_rules" SET "category_id" = v_pix WHERE "sub_category_id" = v_fatura AND "category_id" <> v_pix;
    UPDATE "recurring_transactions" SET "category_id" = v_pix WHERE "sub_category_id" = v_fatura AND "category_id" IS DISTINCT FROM v_pix;
    UPDATE "open_finance_tombstones" SET "category_id" = v_pix WHERE "sub_category_id" = v_fatura AND "category_id" IS DISTINCT FROM v_pix;

    -- A migration anterior mandou o credito do cartao ("Pagamento recebido") para a transferencia entre
    -- contas; agora ele volta para a fatura, que aceita receita.
    IF v_transf IS NOT NULL THEN
        UPDATE "transactions" SET "sub_category_id" = v_fatura
        WHERE "sub_category_id" = v_transf AND "type" = 'income'
          AND ("description" ILIKE 'pagamento recebido' OR "description" ILIKE 'pagamento com saldo%');
    END IF;
END $$;
