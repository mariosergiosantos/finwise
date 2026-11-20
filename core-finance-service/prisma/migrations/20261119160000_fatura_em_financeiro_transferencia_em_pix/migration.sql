-- Reorganiza onde ficam o pagamento de fatura e a transferencia entre contas (aditiva e idempotente).
--
-- A raiz "Entre contas próprias" (migration anterior) nao deve existir:
--   * "Pagamento de fatura do cartão"  -> sub de "Financeiro";
--   * "Transferência entre contas"     -> sub de "PIX e Transferências".
--
-- "Financeiro" so aceita despesa. O credito "Pagamento recebido" no cartao e receita, entao ele vai
-- para "Transferência entre contas" ("PIX e Transferências" aceita os dois tipos): o dinheiro so
-- trocou de conta. O debito na conta continua sendo "Pagamento de fatura do cartão".

-- Subs novas ---------------------------------------------------------------------------------------
INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at")
SELECT gen_random_uuid(), v.name, p."id", NULLIF(v.transaction_type, '')::"transaction_type", NULL, TRUE, NOW(), NOW()
FROM (VALUES
    ('Financeiro',           'Pagamento de fatura do cartão', 'expense'),
    ('PIX e Transferências', 'Transferência entre contas',    '')
) AS v(parent, name, transaction_type)
JOIN "categories" p ON p."name" = v.parent AND p."parent_id" IS NULL AND p."is_system"
WHERE NOT EXISTS (
    SELECT 1 FROM "categories" c WHERE c."parent_id" = p."id" AND c."name" = v.name AND c."is_system"
);

-- Dados e raiz antiga -----------------------------------------------------------------------------
DO $$
DECLARE
    v_old_root   UUID;
    v_old_fatura UUID;
    v_old_transf UUID;
    v_fin        UUID;
    v_pix        UUID;
    v_new_fatura UUID;
    v_new_transf UUID;
BEGIN
    SELECT "id" INTO v_old_root FROM "categories" WHERE "name" = 'Entre contas próprias' AND "parent_id" IS NULL AND "is_system" LIMIT 1;
    IF v_old_root IS NULL THEN
        RETURN;
    END IF;

    SELECT "id" INTO v_fin FROM "categories" WHERE "name" = 'Financeiro' AND "parent_id" IS NULL AND "is_system" LIMIT 1;
    SELECT "id" INTO v_pix FROM "categories" WHERE "name" = 'PIX e Transferências' AND "parent_id" IS NULL AND "is_system" LIMIT 1;
    SELECT "id" INTO v_new_fatura FROM "categories" WHERE "name" = 'Pagamento de fatura do cartão' AND "parent_id" = v_fin AND "is_system" LIMIT 1;
    SELECT "id" INTO v_new_transf FROM "categories" WHERE "name" = 'Transferência entre contas' AND "parent_id" = v_pix AND "is_system" LIMIT 1;
    IF v_new_fatura IS NULL OR v_new_transf IS NULL THEN
        RETURN;
    END IF;

    SELECT "id" INTO v_old_fatura FROM "categories" WHERE "name" = 'Pagamento de fatura do cartão' AND "parent_id" = v_old_root LIMIT 1;
    SELECT "id" INTO v_old_transf FROM "categories" WHERE "name" = 'Transferência entre contas' AND "parent_id" = v_old_root LIMIT 1;

    IF v_old_fatura IS NOT NULL THEN
        -- Debito (despesa) fica em Financeiro; credito no cartao (receita) vai para a transferencia.
        UPDATE "transactions" SET "category_id" = v_fin, "sub_category_id" = v_new_fatura WHERE "sub_category_id" = v_old_fatura AND "type" = 'expense';
        UPDATE "transactions" SET "category_id" = v_pix, "sub_category_id" = v_new_transf WHERE "sub_category_id" = v_old_fatura AND "type" = 'income';
        UPDATE "categorization_rules" SET "category_id" = v_fin, "sub_category_id" = v_new_fatura WHERE "sub_category_id" = v_old_fatura AND "type" = 'expense';
        UPDATE "categorization_rules" SET "category_id" = v_pix, "sub_category_id" = v_new_transf WHERE "sub_category_id" = v_old_fatura AND "type" = 'income';
        UPDATE "recurring_transactions" SET "category_id" = v_fin, "sub_category_id" = v_new_fatura WHERE "sub_category_id" = v_old_fatura AND "type" = 'expense';
        UPDATE "recurring_transactions" SET "category_id" = v_pix, "sub_category_id" = v_new_transf WHERE "sub_category_id" = v_old_fatura AND "type" = 'income';
        -- O rastro de exclusao nao guarda o tipo; a maioria e debito.
        UPDATE "open_finance_tombstones" SET "category_id" = v_fin, "sub_category_id" = v_new_fatura WHERE "sub_category_id" = v_old_fatura;
    END IF;

    IF v_old_transf IS NOT NULL THEN
        UPDATE "transactions" SET "category_id" = v_pix, "sub_category_id" = v_new_transf WHERE "sub_category_id" = v_old_transf;
        UPDATE "categorization_rules" SET "category_id" = v_pix, "sub_category_id" = v_new_transf WHERE "sub_category_id" = v_old_transf;
        UPDATE "recurring_transactions" SET "category_id" = v_pix, "sub_category_id" = v_new_transf WHERE "sub_category_id" = v_old_transf;
        UPDATE "open_finance_tombstones" SET "category_id" = v_pix, "sub_category_id" = v_new_transf WHERE "sub_category_id" = v_old_transf;
    END IF;

    -- A raiz antiga so sai se nada mais a referenciar (senao fica, sem prejuizo).
    IF NOT EXISTS (SELECT 1 FROM "transactions" WHERE "category_id" = v_old_root OR "sub_category_id" IN (v_old_fatura, v_old_transf))
       AND NOT EXISTS (SELECT 1 FROM "categorization_rules" WHERE "category_id" = v_old_root OR "sub_category_id" IN (v_old_fatura, v_old_transf))
       AND NOT EXISTS (SELECT 1 FROM "recurring_transactions" WHERE "category_id" = v_old_root OR "sub_category_id" IN (v_old_fatura, v_old_transf))
       AND NOT EXISTS (SELECT 1 FROM "budgets" WHERE "category_id" IN (v_old_root, v_old_fatura, v_old_transf))
       AND NOT EXISTS (SELECT 1 FROM "goals" WHERE "category_id" IN (v_old_root, v_old_fatura, v_old_transf))
    THEN
        DELETE FROM "user_category_visibility" WHERE "category_id" IN (v_old_root, v_old_fatura, v_old_transf);
        DELETE FROM "categories" WHERE "id" IN (v_old_fatura, v_old_transf);
        DELETE FROM "categories" WHERE "id" = v_old_root;
    END IF;
END $$;
