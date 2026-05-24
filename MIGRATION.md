# FinWise Hub — Migration Tracker

Arquivo de acompanhamento da migração do monolito Fastify para microserviços por domínio.
Atualizar este arquivo a cada PR/commit relevante, marcando os itens concluídos.

---

## Fase 0 — Preparação e Admin Service

- [x] Criar MIGRATION.md
- [x] Migração Prisma: Promotion, Coupon, CouponRedemption (schema validado, Prisma client regenerado)
- [x] Renomear modules/subscriptions → modules/billing (módulo antigo mantido para rollback; app.ts usa billing)
- [x] Abstrair check-feature (FeatureGate interface em src/lib/feature-gate.interface.ts)
- [ ] Admin Service: scaffold Fastify + Prisma (admin_db)
- [ ] Admin Service: schema AdminUser, AdminAuditLog
- [ ] Admin Service: conexão billing_db com role restrito
- [ ] Admin Service: endpoints /admin/auth/*
- [ ] Admin Service: endpoints /admin/plans/*
- [ ] Admin Service: endpoints /admin/promotions/*
- [ ] Admin Service: endpoints /admin/coupons/*
- [ ] Admin Service: endpoint /admin/users/:id/subscription/override
- [ ] Admin Service: publicação Redis Streams billing.plan_updated
- [ ] Docker: rede admin_net isolada
- [ ] Smoke tests Fase 0

## Fase 1 — wealth-service

- [ ] Criar wealth-service (Fastify + Prisma + wealth_db)
- [ ] Migrar modelos: investments, financings, institutions, institution_products
- [ ] Dual-write no monolito (janela de migração de dados)
- [ ] nginx: rotear /investments/* /financings/* /institutions/* → wealth-service
- [ ] Desativar handlers no monolito
- [ ] Smoke tests Fase 1

## Fase 2 — auth-service + billing-service

- [ ] Criar auth-service (auth_db)
- [ ] Claim planType no JWT access token
- [ ] Criar billing-service (billing_db)
- [ ] Endpoint GET /internal/subscriptions/:userId/features com cache Redis 5 min
- [ ] Trocar check-feature: in-process → HTTP billing-service
- [ ] Consolidar current-plan.ts + subscription.service.ts em billing-service
- [ ] Redis Streams: billing.plan_updated → auth, core
- [ ] Migração de dados (dual-write)
- [ ] nginx: /auth/* /me/* → auth; /plans /subscriptions/* → billing
- [ ] Remover módulos auth/ e billing/ do monolito
- [ ] Smoke tests Fase 2

## Fase 3 — core-finance-service + ai-service

- [ ] Criar ai-service (ai_db) com worker Redis Streams ai.categorization_requests
- [ ] Criar core-finance-service (core_db)
- [ ] Comunicação async core → ai-service para categorização
- [ ] Migração de dados (dual-write)
- [ ] nginx: todos os domínios financeiros → core-finance-service
- [ ] Desativar monolito após validação
- [ ] Smoke tests Fase 3 — estado final: 6 serviços + admin + nginx
