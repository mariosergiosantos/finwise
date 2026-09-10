-- Seed: 10 categorias raiz do sistema com UUIDs aleatórios
INSERT INTO "categories" ("id", "name", "transaction_type", "rule_type", "is_system", "created_at", "updated_at") VALUES
    ('67ae5a84-ea14-406f-a002-bda58c79cb23', 'Alimentação',          'expense', NULL,               TRUE, NOW(), NOW()),
    ('f7d2fb26-c240-431e-a1e5-862004fa5c2e', 'Transporte',           'expense', 'ESSENTIAL',        TRUE, NOW(), NOW()),
    ('01119be1-0b0a-4f47-ae26-5cf5e5134ad9', 'Moradia',              'expense', 'ESSENTIAL',        TRUE, NOW(), NOW()),
    ('ba327084-6067-4fdb-aef6-21f47d15cd8f', 'Saúde',                'expense', 'ESSENTIAL',        TRUE, NOW(), NOW()),
    ('e9e9bcad-712a-449e-b12e-09016c1f03fc', 'Lazer/Entretenimento', 'expense', 'LIFESTYLE',        TRUE, NOW(), NOW()),
    ('439ff05a-760a-4e4b-92d8-ade2ac5bde55', 'Educação',             'expense', 'ESSENTIAL',        TRUE, NOW(), NOW()),
    ('6062b8fe-f662-4139-bb13-5af0238f7f2d', 'Compras',              'expense', 'LIFESTYLE',        TRUE, NOW(), NOW()),
    ('56460db6-5f5c-4d0e-be0c-0eed5dd1a39b', 'Financeiro',           'expense', 'FINANCIAL_GOALS',  TRUE, NOW(), NOW()),
    ('7ad29e87-9c28-42ab-9e49-4db02589c271', 'Receitas',             'income',  NULL,               TRUE, NOW(), NOW()),
    ('0dc515f4-8032-4422-a4f1-617b6539689a', 'Outros',               NULL,      NULL,               TRUE, NOW(), NOW());

-- Seed: subcategorias de Alimentação
INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at") VALUES
    ('88f38436-989a-4d56-9752-c7dd7fc22854', 'Restaurante',      '67ae5a84-ea14-406f-a002-bda58c79cb23', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW()),
    ('89e78192-55df-404d-9997-d20485443b8a', 'Supermercado',     '67ae5a84-ea14-406f-a002-bda58c79cb23', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('29b81c20-bf86-4170-b77b-e25b8947d1a1', 'Delivery/Lanches', '67ae5a84-ea14-406f-a002-bda58c79cb23', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW()),
    ('2866a3f8-8b16-47e9-95f7-defe5d7a688d', 'Café/Padaria',     '67ae5a84-ea14-406f-a002-bda58c79cb23', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW());

-- Seed: subcategorias de Transporte
INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at") VALUES
    ('4b22ddea-44f6-4d94-9c80-fa42c17c2122', 'Uber/99',                'f7d2fb26-c240-431e-a1e5-862004fa5c2e', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW()),
    ('91839358-e0f5-4edb-8c9b-2d1900d7b982', 'Combustível',            'f7d2fb26-c240-431e-a1e5-862004fa5c2e', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('3c9f6a9c-bd1a-48bd-a360-45ae66c41c67', 'Pedágio/Estacionamento', 'f7d2fb26-c240-431e-a1e5-862004fa5c2e', 'expense', NULL,        TRUE, NOW(), NOW()),
    ('fce95f41-6353-453e-83e5-dd40b7aba7b7', 'Manutenção Veículo',     'f7d2fb26-c240-431e-a1e5-862004fa5c2e', 'expense', NULL,        TRUE, NOW(), NOW()),
    ('8a4a4b2c-9d3f-4cac-acf3-ce19f8ac2ba4', 'Transporte Público',     'f7d2fb26-c240-431e-a1e5-862004fa5c2e', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW());

-- Seed: subcategorias de Moradia
INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at") VALUES
    ('6e2e08a1-848e-4d2d-8cc5-9a824a8bbb04', 'Aluguel/Financiamento', '01119be1-0b0a-4f47-ae26-5cf5e5134ad9', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('aef2af22-9b29-4195-aad9-dabd6e0c4785', 'Condomínio',            '01119be1-0b0a-4f47-ae26-5cf5e5134ad9', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('429db5a9-259c-476b-92bf-4ba60f83f777', 'Luz',                   '01119be1-0b0a-4f47-ae26-5cf5e5134ad9', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('2fa37275-7026-426e-a22c-5ba6bd3e9947', 'Água/Gás',              '01119be1-0b0a-4f47-ae26-5cf5e5134ad9', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('1bb78a0f-f45f-4e42-a6c9-eb15bbcd8b7f', 'Internet/TV/Telefone',  '01119be1-0b0a-4f47-ae26-5cf5e5134ad9', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('7da010dd-7ed1-4d15-9fdd-6e52e9fe4ceb', 'Reparos/Decoração',     '01119be1-0b0a-4f47-ae26-5cf5e5134ad9', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('4e8a2e04-5381-4345-9a8f-5450e7b3c1e9', 'Faxina/Manutenção',     '01119be1-0b0a-4f47-ae26-5cf5e5134ad9', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW());

-- Seed: subcategorias de Saúde
INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at") VALUES
    ('ad9d02e0-90af-4297-8b89-9126b553f27e', 'Farmácia',          'ba327084-6067-4fdb-aef6-21f47d15cd8f', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('f4f85a1e-f0b3-4613-ae0e-39f5fa92bce5', 'Consulta/Exames',   'ba327084-6067-4fdb-aef6-21f47d15cd8f', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('705da889-5097-4838-8d9c-8c24aa6d0739', 'Plano de Saúde',    'ba327084-6067-4fdb-aef6-21f47d15cd8f', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('1ea49685-dca0-48e4-9baf-2a4c863b1f35', 'Academia/Esportes', 'ba327084-6067-4fdb-aef6-21f47d15cd8f', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('9113e941-8b8d-4587-b181-fd7a57c10b1b', 'Dentista/Oftalmo',  'ba327084-6067-4fdb-aef6-21f47d15cd8f', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW());

-- Seed: subcategorias de Lazer/Entretenimento
INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at") VALUES
    ('83859955-ed89-4923-8837-74c74d0fa8cb', 'Viagens/Hospedagem',          'e9e9bcad-712a-449e-b12e-09016c1f03fc', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW()),
    ('7e019ee3-6342-4b68-947e-260987054ea1', 'Streaming (Netflix/Spotify)', 'e9e9bcad-712a-449e-b12e-09016c1f03fc', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW()),
    ('d2a798cf-c507-45fe-9e20-cdfb82213dac', 'Bares/Eventos',               'e9e9bcad-712a-449e-b12e-09016c1f03fc', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW()),
    ('fe12aa05-c0d8-4f25-bf35-d5dec104e519', 'Cinema/Teatro/Cultura',       'e9e9bcad-712a-449e-b12e-09016c1f03fc', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW()),
    ('87a46a0d-4056-44df-8d69-a6482fce7503', 'Jogos/Hobbies',               'e9e9bcad-712a-449e-b12e-09016c1f03fc', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW());

-- Seed: subcategorias de Educação
INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at") VALUES
    ('1aecc4e7-0a20-4173-8012-899275cf1cb7', 'Faculdade/Escola', '439ff05a-760a-4e4b-92d8-ade2ac5bde55', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('7fc3e383-3f25-44b7-a757-c588a59560a5', 'Cursos/Workshop',  '439ff05a-760a-4e4b-92d8-ade2ac5bde55', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('32f5ff8d-ef29-4bdf-ab0b-bc9b85713417', 'Livros/Papelaria', '439ff05a-760a-4e4b-92d8-ade2ac5bde55', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW()),
    ('faee80f6-75c3-4632-808f-799b02c57e07', 'Idiomas',          '439ff05a-760a-4e4b-92d8-ade2ac5bde55', 'expense', 'ESSENTIAL', TRUE, NOW(), NOW());

-- Seed: subcategorias de Compras
INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at") VALUES
    ('3844dded-6afb-4899-8b32-511d542a970f', 'Roupas/Acessórios',    '6062b8fe-f662-4139-bb13-5af0238f7f2d', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW()),
    ('ccb0055c-7f58-4c0a-94a4-bbb571803813', 'Eletrônicos/Hardware',  '6062b8fe-f662-4139-bb13-5af0238f7f2d', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW()),
    ('5207c25c-8d4d-4093-a3d1-ad77fffd0101', 'Cosméticos/Higiene',   '6062b8fe-f662-4139-bb13-5af0238f7f2d', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW()),
    ('13aaa856-41cb-4f3b-8d3a-39e17958d9c5', 'Presentes',            '6062b8fe-f662-4139-bb13-5af0238f7f2d', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW()),
    ('2f6ac5ac-151b-4e1c-8dd9-7013e88e36f0', 'Pets (Ração/Vet)',     '6062b8fe-f662-4139-bb13-5af0238f7f2d', 'expense', 'LIFESTYLE', TRUE, NOW(), NOW());

-- Seed: subcategorias de Financeiro
INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at") VALUES
    ('ab36a3b9-c9ed-4a93-8201-a6fd7c239af8', 'Investimentos',        '56460db6-5f5c-4d0e-be0c-0eed5dd1a39b', 'expense', 'FINANCIAL_GOALS', TRUE, NOW(), NOW()),
    ('9501c346-8bfe-40ab-a7b5-6bfcdeef8f25', 'Taxas/Juros',          '56460db6-5f5c-4d0e-be0c-0eed5dd1a39b', 'expense', 'FINANCIAL_GOALS', TRUE, NOW(), NOW()),
    ('a54d697e-c957-4b3c-b130-306beaaac072', 'Empréstimos/Parcelas', '56460db6-5f5c-4d0e-be0c-0eed5dd1a39b', 'expense', 'FINANCIAL_GOALS', TRUE, NOW(), NOW()),
    ('9c8b37a9-ffd4-4bb1-bad9-77f73c567a6b', 'Seguros',              '56460db6-5f5c-4d0e-be0c-0eed5dd1a39b', 'expense', 'FINANCIAL_GOALS', TRUE, NOW(), NOW());

-- Seed: subcategorias de Receitas
INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at") VALUES
    ('37c22d58-cc5d-4b81-85e2-62d89f7dc430', 'Salário/Pró-labore',     '7ad29e87-9c28-42ab-9e49-4db02589c271', 'income', NULL, TRUE, NOW(), NOW()),
    ('cc177973-a0cf-487f-a9dd-486904cdf1c2', 'Freelance/Serviços',     '7ad29e87-9c28-42ab-9e49-4db02589c271', 'income', NULL, TRUE, NOW(), NOW()),
    ('5266fa34-15e1-4125-8897-b626866844c3', 'Dividendos/Rendimentos', '7ad29e87-9c28-42ab-9e49-4db02589c271', 'income', NULL, TRUE, NOW(), NOW()),
    ('c30b7a74-0540-42ca-a200-5746696575a7', 'Vendas/Reembolso',       '7ad29e87-9c28-42ab-9e49-4db02589c271', 'income', NULL, TRUE, NOW(), NOW());

-- Seed: subcategorias de Outros
INSERT INTO "categories" ("id", "name", "parent_id", "transaction_type", "rule_type", "is_system", "created_at", "updated_at") VALUES
    ('df5312a0-3708-4c49-961d-63b6563d5c07', 'Doações/Caridade',        '0dc515f4-8032-4422-a4f1-617b6539689a', NULL, NULL, TRUE, NOW(), NOW()),
    ('140a4b6a-3c03-477d-9358-520acaccfc34', 'Encargos/Impostos',       '0dc515f4-8032-4422-a4f1-617b6539689a', NULL, NULL, TRUE, NOW(), NOW()),
    ('b5e22ebb-76a8-4c0c-bdfd-a92a4af49f2e', 'Não Classificado',        '0dc515f4-8032-4422-a4f1-617b6539689a', NULL, NULL, TRUE, NOW(), NOW()),
    ('e29522c8-5c48-43fd-bf64-73c757e1835d', 'Outros/Não Classificado', '0dc515f4-8032-4422-a4f1-617b6539689a', NULL, NULL, TRUE, NOW(), NOW());
