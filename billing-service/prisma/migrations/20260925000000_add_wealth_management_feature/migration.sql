-- Bug 6: investimentos, financiamentos e instituicoes (wealth-service) passam a ser
-- exclusivos de PRO e FAMILY. Aditiva e idempotente: o deploy so roda
-- `prisma migrate deploy` (sem seed), entao a feature e os vinculos nascem aqui.
INSERT INTO "features" ("id", "key", "label", "description", "type", "unit", "sort_order", "updated_at")
VALUES ('f0000000-0000-4000-8000-000000000009', 'wealth_management', 'Investimentos e financiamentos', NULL, 'BOOLEAN', NULL, 9, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

-- Vincula aos planos pagos existentes, localizados por tipo (os ids variam por ambiente).
INSERT INTO "plan_features" ("id", "plan_id", "feature_id", "limit")
SELECT gen_random_uuid(), p."id", f."id", NULL
FROM "plans" p
JOIN "features" f ON f."key" = 'wealth_management'
WHERE p."type" IN ('PRO', 'FAMILY')
ON CONFLICT ("plan_id", "feature_id") DO NOTHING;
