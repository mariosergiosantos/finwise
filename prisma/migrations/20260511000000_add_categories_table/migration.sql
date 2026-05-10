-- CreateEnum
CREATE TYPE "category_rule_type" AS ENUM ('ESSENTIAL', 'LIFESTYLE', 'FINANCIAL_GOALS');

-- CreateTable
CREATE TABLE "categories" (
    "id"         UUID NOT NULL,
    "name"       TEXT NOT NULL,
    "parent_id"  UUID,
    "user_id"    UUID,
    "rule_type"  "category_rule_type",
    "is_system"  BOOLEAN NOT NULL DEFAULT FALSE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "categories_parent_id_idx" ON "categories"("parent_id");

-- CreateIndex
CREATE INDEX "categories_user_id_idx" ON "categories"("user_id");

-- AddForeignKey (self-referential)
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey"
    FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey (user)
ALTER TABLE "categories" ADD CONSTRAINT "categories_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed: 10 categorias pai com UUIDs fixos
INSERT INTO "categories" ("id", "name", "rule_type", "is_system") VALUES
    ('a1000000-0000-4000-8000-000000000001', 'Alimentação',          NULL,               TRUE),
    ('a1000000-0000-4000-8000-000000000002', 'Transporte',           'ESSENTIAL',        TRUE),
    ('a1000000-0000-4000-8000-000000000003', 'Moradia',              'ESSENTIAL',        TRUE),
    ('a1000000-0000-4000-8000-000000000004', 'Saúde',                'ESSENTIAL',        TRUE),
    ('a1000000-0000-4000-8000-000000000005', 'Lazer/Entretenimento', 'LIFESTYLE',        TRUE),
    ('a1000000-0000-4000-8000-000000000006', 'Educação',             'ESSENTIAL',        TRUE),
    ('a1000000-0000-4000-8000-000000000007', 'Compras',              'LIFESTYLE',        TRUE),
    ('a1000000-0000-4000-8000-000000000008', 'Financeiro',           'FINANCIAL_GOALS',  TRUE),
    ('a1000000-0000-4000-8000-000000000009', 'Receitas',             NULL,               TRUE),
    ('a1000000-0000-4000-8000-000000000010', 'Outros',               NULL,               TRUE);

-- Seed: subcategorias de Alimentação
INSERT INTO "categories" ("id", "name", "parent_id", "rule_type", "is_system") VALUES
    ('b1000000-0000-4000-8000-000000000001', 'Restaurante',      'a1000000-0000-4000-8000-000000000001', 'LIFESTYLE', TRUE),
    ('b1000000-0000-4000-8000-000000000002', 'Supermercado',     'a1000000-0000-4000-8000-000000000001', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000003', 'Delivery/Lanches', 'a1000000-0000-4000-8000-000000000001', 'LIFESTYLE', TRUE),
    ('b1000000-0000-4000-8000-000000000004', 'Café/Padaria',     'a1000000-0000-4000-8000-000000000001', 'LIFESTYLE', TRUE);

-- Seed: subcategorias de Transporte
INSERT INTO "categories" ("id", "name", "parent_id", "rule_type", "is_system") VALUES
    ('b1000000-0000-4000-8000-000000000005', 'Uber/99',               'a1000000-0000-4000-8000-000000000002', 'LIFESTYLE', TRUE),
    ('b1000000-0000-4000-8000-000000000006', 'Combustível',           'a1000000-0000-4000-8000-000000000002', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000007', 'Pedágio/Estacionamento','a1000000-0000-4000-8000-000000000002', NULL,        TRUE),
    ('b1000000-0000-4000-8000-000000000008', 'Manutenção Veículo',    'a1000000-0000-4000-8000-000000000002', NULL,        TRUE),
    ('b1000000-0000-4000-8000-000000000009', 'Transporte Público',    'a1000000-0000-4000-8000-000000000002', 'ESSENTIAL', TRUE);

-- Seed: subcategorias de Moradia (todas ESSENTIAL)
INSERT INTO "categories" ("id", "name", "parent_id", "rule_type", "is_system") VALUES
    ('b1000000-0000-4000-8000-000000000010', 'Aluguel/Financiamento', 'a1000000-0000-4000-8000-000000000003', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000011', 'Condomínio',            'a1000000-0000-4000-8000-000000000003', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000012', 'Luz',                   'a1000000-0000-4000-8000-000000000003', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000013', 'Água/Gás',              'a1000000-0000-4000-8000-000000000003', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000014', 'Internet/TV/Telefone',  'a1000000-0000-4000-8000-000000000003', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000015', 'Reparos/Decoração',     'a1000000-0000-4000-8000-000000000003', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000016', 'Faxina/Manutenção',     'a1000000-0000-4000-8000-000000000003', 'ESSENTIAL', TRUE);

-- Seed: subcategorias de Saúde (todas ESSENTIAL)
INSERT INTO "categories" ("id", "name", "parent_id", "rule_type", "is_system") VALUES
    ('b1000000-0000-4000-8000-000000000017', 'Farmácia',          'a1000000-0000-4000-8000-000000000004', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000018', 'Consulta/Exames',   'a1000000-0000-4000-8000-000000000004', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000019', 'Plano de Saúde',    'a1000000-0000-4000-8000-000000000004', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000020', 'Academia/Esportes', 'a1000000-0000-4000-8000-000000000004', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000021', 'Dentista/Oftalmo',  'a1000000-0000-4000-8000-000000000004', 'ESSENTIAL', TRUE);

-- Seed: subcategorias de Lazer/Entretenimento (todas LIFESTYLE)
INSERT INTO "categories" ("id", "name", "parent_id", "rule_type", "is_system") VALUES
    ('b1000000-0000-4000-8000-000000000022', 'Viagens/Hospedagem',         'a1000000-0000-4000-8000-000000000005', 'LIFESTYLE', TRUE),
    ('b1000000-0000-4000-8000-000000000023', 'Streaming (Netflix/Spotify)','a1000000-0000-4000-8000-000000000005', 'LIFESTYLE', TRUE),
    ('b1000000-0000-4000-8000-000000000024', 'Bares/Eventos',              'a1000000-0000-4000-8000-000000000005', 'LIFESTYLE', TRUE),
    ('b1000000-0000-4000-8000-000000000025', 'Cinema/Teatro/Cultura',      'a1000000-0000-4000-8000-000000000005', 'LIFESTYLE', TRUE),
    ('b1000000-0000-4000-8000-000000000026', 'Jogos/Hobbies',              'a1000000-0000-4000-8000-000000000005', 'LIFESTYLE', TRUE);

-- Seed: subcategorias de Educação (todas ESSENTIAL)
INSERT INTO "categories" ("id", "name", "parent_id", "rule_type", "is_system") VALUES
    ('b1000000-0000-4000-8000-000000000027', 'Faculdade/Escola', 'a1000000-0000-4000-8000-000000000006', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000028', 'Cursos/Workshop',  'a1000000-0000-4000-8000-000000000006', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000029', 'Livros/Papelaria', 'a1000000-0000-4000-8000-000000000006', 'ESSENTIAL', TRUE),
    ('b1000000-0000-4000-8000-000000000030', 'Idiomas',          'a1000000-0000-4000-8000-000000000006', 'ESSENTIAL', TRUE);

-- Seed: subcategorias de Compras (todas LIFESTYLE)
INSERT INTO "categories" ("id", "name", "parent_id", "rule_type", "is_system") VALUES
    ('b1000000-0000-4000-8000-000000000031', 'Roupas/Acessórios',    'a1000000-0000-4000-8000-000000000007', 'LIFESTYLE', TRUE),
    ('b1000000-0000-4000-8000-000000000032', 'Eletrônicos/Hardware',  'a1000000-0000-4000-8000-000000000007', 'LIFESTYLE', TRUE),
    ('b1000000-0000-4000-8000-000000000033', 'Cosméticos/Higiene',   'a1000000-0000-4000-8000-000000000007', 'LIFESTYLE', TRUE),
    ('b1000000-0000-4000-8000-000000000034', 'Presentes',            'a1000000-0000-4000-8000-000000000007', 'LIFESTYLE', TRUE),
    ('b1000000-0000-4000-8000-000000000035', 'Pets (Ração/Vet)',     'a1000000-0000-4000-8000-000000000007', 'LIFESTYLE', TRUE);

-- Seed: subcategorias de Financeiro (todas FINANCIAL_GOALS)
INSERT INTO "categories" ("id", "name", "parent_id", "rule_type", "is_system") VALUES
    ('b1000000-0000-4000-8000-000000000036', 'Investimentos',         'a1000000-0000-4000-8000-000000000008', 'FINANCIAL_GOALS', TRUE),
    ('b1000000-0000-4000-8000-000000000037', 'Taxas/Juros',           'a1000000-0000-4000-8000-000000000008', 'FINANCIAL_GOALS', TRUE),
    ('b1000000-0000-4000-8000-000000000038', 'Empréstimos/Parcelas',  'a1000000-0000-4000-8000-000000000008', 'FINANCIAL_GOALS', TRUE),
    ('b1000000-0000-4000-8000-000000000039', 'Seguros',               'a1000000-0000-4000-8000-000000000008', 'FINANCIAL_GOALS', TRUE);

-- Seed: subcategorias de Receitas (sem ruleType)
INSERT INTO "categories" ("id", "name", "parent_id", "rule_type", "is_system") VALUES
    ('b1000000-0000-4000-8000-000000000040', 'Salário/Pró-labore',     'a1000000-0000-4000-8000-000000000009', NULL, TRUE),
    ('b1000000-0000-4000-8000-000000000041', 'Freelance/Serviços',     'a1000000-0000-4000-8000-000000000009', NULL, TRUE),
    ('b1000000-0000-4000-8000-000000000042', 'Dividendos/Rendimentos', 'a1000000-0000-4000-8000-000000000009', NULL, TRUE),
    ('b1000000-0000-4000-8000-000000000043', 'Vendas/Reembolso',       'a1000000-0000-4000-8000-000000000009', NULL, TRUE);

-- Seed: subcategorias de Outros (sem ruleType)
INSERT INTO "categories" ("id", "name", "parent_id", "rule_type", "is_system") VALUES
    ('b1000000-0000-4000-8000-000000000044', 'Doações/Caridade',        'a1000000-0000-4000-8000-000000000010', NULL, TRUE),
    ('b1000000-0000-4000-8000-000000000045', 'Encargos/Impostos',       'a1000000-0000-4000-8000-000000000010', NULL, TRUE),
    ('b1000000-0000-4000-8000-000000000046', 'Não Classificado',        'a1000000-0000-4000-8000-000000000010', NULL, TRUE),
    ('b1000000-0000-4000-8000-000000000047', 'Outros/Não Classificado', 'a1000000-0000-4000-8000-000000000010', NULL, TRUE);

-- Adicionar colunas FK nas tabelas existentes (nullable para permitir backfill)
ALTER TABLE "transactions"
    ADD COLUMN "category_id"     UUID,
    ADD COLUMN "sub_category_id" UUID;

ALTER TABLE "budgets"
    ADD COLUMN "category_id" UUID;

-- Backfill: mapear nomes existentes para UUIDs das categorias de sistema
UPDATE "transactions" t
SET "category_id" = c.id
FROM "categories" c
WHERE c.name = t.category
  AND c.parent_id IS NULL
  AND c.user_id IS NULL;

UPDATE "transactions" t
SET "sub_category_id" = c.id
FROM "categories" c
WHERE c.name = t.sub_category
  AND c.parent_id IS NOT NULL
  AND c.user_id IS NULL;

UPDATE "budgets" b
SET "category_id" = c.id
FROM "categories" c
WHERE c.name = b.category
  AND c.parent_id IS NULL
  AND c.user_id IS NULL;

-- Fallback: linhas sem correspondência → "Outros"
UPDATE "transactions"
SET "category_id" = 'a1000000-0000-4000-8000-000000000010'
WHERE "category_id" IS NULL;

UPDATE "budgets"
SET "category_id" = 'a1000000-0000-4000-8000-000000000010'
WHERE "category_id" IS NULL;

-- Remover colunas string antigas
ALTER TABLE "transactions"
    DROP COLUMN "category",
    DROP COLUMN "sub_category";

ALTER TABLE "budgets"
    DROP COLUMN "category";

-- Tornar category_id NOT NULL em budgets (transactions mantém nullable para subCategoryId)
ALTER TABLE "budgets" ALTER COLUMN "category_id" SET NOT NULL;

-- Adicionar FKs
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_fkey"
    FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "transactions" ADD CONSTRAINT "transactions_sub_category_id_fkey"
    FOREIGN KEY ("sub_category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "budgets" ADD CONSTRAINT "budgets_category_id_fkey"
    FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Remover índices antigos
DROP INDEX IF EXISTS "transactions_user_id_category_idx";
DROP INDEX IF EXISTS "transactions_user_id_sub_category_idx";
DROP INDEX IF EXISTS "budgets_user_id_category_key";

-- Criar novos índices
CREATE INDEX "transactions_user_id_category_id_idx" ON "transactions"("user_id", "category_id");
CREATE INDEX "transactions_user_id_sub_category_id_idx" ON "transactions"("user_id", "sub_category_id");
CREATE UNIQUE INDEX "budgets_user_id_category_id_key" ON "budgets"("user_id", "category_id");
