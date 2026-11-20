-- Revisao das categorias padrao (aditiva e idempotente: cada insercao checa se ja existe, porque a
-- unique (name, parent_id, user_id) nao protege linhas com user_id nulo).
--
-- 1. Duas raizes novas: "PIX e Transferências" (PIX/TED de e para pessoas) e "Assinaturas".
-- 2. Subcategorias novas nas raizes que ja existem.
-- 3. rule_type das subs de Transporte que estavam nulas (ficavam "sem tipo" no plano da renda).
-- 4. Fallback unico: a sub de Outros que a IA usa quando nao sabe passa a se chamar "Não Classificado".

-- Raizes ------------------------------------------------------------------------------------------
INSERT INTO "categories" ("id", "name", "transaction_type", "rule_type", "is_system", "created_at", "updated_at")
SELECT gen_random_uuid(), v.name, NULLIF(v.transaction_type, '')::"transaction_type", NULLIF(v.rule_type, '')::"category_rule_type", TRUE, NOW(), NOW()
FROM (VALUES
    ('PIX e Transferências', '',        ''),
    ('Assinaturas',          'expense', 'LIFESTYLE')
) AS v(name, transaction_type, rule_type)
WHERE NOT EXISTS (
    SELECT 1 FROM "categories" c WHERE c."name" = v.name AND c."parent_id" IS NULL AND c."is_system"
);

-- Subcategorias -----------------------------------------------------------------------------------
-- PIX/TED para pessoa e despesa comum (nao e transferencia entre contas proprias: essas a deteccao
-- de transferencias tira dos totais). Sem rule_type de proposito: nao se sabe se e essencial ou lazer,
-- e "sem tipo" e honesto (o usuario ajusta).
INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at")
SELECT gen_random_uuid(), v.name, p."id", NULLIF(v.transaction_type, '')::"transaction_type", NULLIF(v.rule_type, '')::"category_rule_type", TRUE, NOW(), NOW()
FROM (VALUES
    ('PIX e Transferências', 'Enviado a pessoas',        'expense', ''),
    ('PIX e Transferências', 'Recebido de pessoas',      'income',  ''),
    ('Transporte',           'IPVA/Licenciamento/Multas', 'expense', 'ESSENTIAL'),
    ('Compras',              'Marketplace/Lojas online', 'expense', 'LIFESTYLE'),
    ('Compras',              'Casa/Utilidades',          'expense', 'LIFESTYLE'),
    ('Compras',              'Salão/Barbearia/Estética', 'expense', 'LIFESTYLE'),
    ('Assinaturas',          'Software/IA/Nuvem',        'expense', 'LIFESTYLE'),
    ('Assinaturas',          'Outras assinaturas',       'expense', 'LIFESTYLE'),
    ('Receitas',             '13º/Férias/Bônus',         'income',  ''),
    ('Receitas',             'Benefícios (INSS/FGTS)',   'income',  ''),
    ('Receitas',             'Cashback/Estorno',         'income',  ''),
    ('Receitas',             'Resgate de investimento',  'income',  '')
) AS v(parent, name, transaction_type, rule_type)
JOIN "categories" p ON p."name" = v.parent AND p."parent_id" IS NULL AND p."is_system"
WHERE NOT EXISTS (
    SELECT 1 FROM "categories" c WHERE c."parent_id" = p."id" AND c."name" = v.name AND c."is_system"
);

-- Subs de Transporte sem tipo passam a Essencial (so onde ainda estao nulas: nao desfaz ajuste do admin).
UPDATE "categories" c
SET "rule_type" = 'ESSENTIAL', "updated_at" = NOW()
FROM "categories" p
WHERE c."parent_id" = p."id" AND p."name" = 'Transporte' AND p."parent_id" IS NULL AND p."is_system"
  AND c."is_system" AND c."rule_type" IS NULL
  AND c."name" IN ('Pedágio/Estacionamento', 'Manutenção Veículo');

-- Fallback unico --------------------------------------------------------------------------------
-- A migration original criou "Não Classificado" e "Outros/Não Classificado" lado a lado, e alguns
-- bancos so tem uma delas. O codigo passa a procurar "Não Classificado". Casos:
--   so a antiga existe  -> renomeia;
--   nenhuma existe      -> cria;
--   as duas existem     -> repassa as referencias para "Não Classificado" e remove a antiga
--                          (so se nada mais a referenciar; senao ela fica, sem prejuizo).
DO $$
DECLARE
    v_outros UUID;
    v_canon  UUID;
    v_legacy UUID;
BEGIN
    SELECT "id" INTO v_outros FROM "categories" WHERE "name" = 'Outros' AND "parent_id" IS NULL AND "is_system" LIMIT 1;
    IF v_outros IS NULL THEN
        RETURN;
    END IF;

    SELECT "id" INTO v_canon FROM "categories" WHERE "name" = 'Não Classificado' AND "parent_id" = v_outros AND "is_system" LIMIT 1;
    SELECT "id" INTO v_legacy FROM "categories" WHERE "name" = 'Outros/Não Classificado' AND "parent_id" = v_outros AND "is_system" LIMIT 1;

    IF v_legacy IS NULL THEN
        IF v_canon IS NULL THEN
            INSERT INTO "categories" ("id", "name", "parent_id", "is_system", "created_at", "updated_at")
            VALUES (gen_random_uuid(), 'Não Classificado', v_outros, TRUE, NOW(), NOW());
        END IF;
        RETURN;
    END IF;

    IF v_canon IS NULL THEN
        UPDATE "categories" SET "name" = 'Não Classificado', "updated_at" = NOW() WHERE "id" = v_legacy;
        RETURN;
    END IF;

    UPDATE "transactions"             SET "sub_category_id" = v_canon WHERE "sub_category_id" = v_legacy;
    UPDATE "categorization_rules"     SET "sub_category_id" = v_canon WHERE "sub_category_id" = v_legacy;
    UPDATE "recurring_transactions"   SET "sub_category_id" = v_canon WHERE "sub_category_id" = v_legacy;
    UPDATE "open_finance_tombstones"  SET "sub_category_id" = v_canon WHERE "sub_category_id" = v_legacy;

    IF NOT EXISTS (SELECT 1 FROM "budgets" WHERE "category_id" = v_legacy)
       AND NOT EXISTS (SELECT 1 FROM "goals" WHERE "category_id" = v_legacy)
       AND NOT EXISTS (SELECT 1 FROM "categorization_rules" WHERE "category_id" = v_legacy)
       AND NOT EXISTS (SELECT 1 FROM "recurring_transactions" WHERE "category_id" = v_legacy)
       AND NOT EXISTS (SELECT 1 FROM "transactions" WHERE "category_id" = v_legacy)
    THEN
        DELETE FROM "user_category_visibility" WHERE "category_id" = v_legacy;
        DELETE FROM "categories" WHERE "id" = v_legacy;
    END IF;
END $$;
