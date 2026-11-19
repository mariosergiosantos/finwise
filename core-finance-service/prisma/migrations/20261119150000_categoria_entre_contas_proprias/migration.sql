-- Lugar proprio para o pagamento de fatura do cartao (aditiva e idempotente).
--
-- A conta debita (despesa) e o cartao recebe o credito (receita): por isso a raiz nao tem tipo
-- (aceita os dois) e nao tem rule_type (nao e gasto nem meta; o dinheiro so troca de bolso). Antes,
-- esses lancamentos caiam em "Financeiro > Empréstimos/Parcelas" (lado da conta) e em
-- "Receitas > Vendas/Reembolso" (lado do cartao), apesar de ja ficarem fora dos totais.
INSERT INTO "categories" ("id", "name", "transaction_type", "rule_type", "is_system", "created_at", "updated_at")
SELECT gen_random_uuid(), 'Entre contas próprias', NULL, NULL, TRUE, NOW(), NOW()
WHERE NOT EXISTS (
    SELECT 1 FROM "categories" c WHERE c."name" = 'Entre contas próprias' AND c."parent_id" IS NULL AND c."is_system"
);

INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at")
SELECT gen_random_uuid(), v.name, p."id", NULL, NULL, TRUE, NOW(), NOW()
FROM (VALUES
    ('Pagamento de fatura do cartão'),
    ('Transferência entre contas')
) AS v(name)
JOIN "categories" p ON p."name" = 'Entre contas próprias' AND p."parent_id" IS NULL AND p."is_system"
WHERE NOT EXISTS (
    SELECT 1 FROM "categories" c WHERE c."parent_id" = p."id" AND c."name" = v.name AND c."is_system"
);
