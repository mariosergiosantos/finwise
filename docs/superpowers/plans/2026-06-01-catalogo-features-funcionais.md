# Catálogo de Features Funcionais — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o `featureKey` (texto livre) das features funcionais por um catálogo mestre (`Feature`) editável no portal admin, onde cada plano apenas seleciona features do catálogo e define o limite.

**Architecture:** Nova tabela `Feature` no billing_db. `PlanFeature` passa a referenciar `featureId` (FK), presença = habilitada. Os gates continuam recebendo `{ featureKey, limit }` via join `PlanFeature → Feature.key`. CRUD do catálogo exposto no `internal-admin` do billing e proxied pelo admin-service. admin-hub ganha página de catálogo e o editor de features do plano vira uma matriz. `marketingFeatures` e finwise-hub **não mudam**.

**Tech Stack:** Fastify 5, Prisma 7 (adapter-pg), PostgreSQL, Zod, React 19 + Vite, TanStack Query, Podman.

**Convenções operacionais do repo:**
- billing-service roda em container (precisa `npm run build` + `podman compose up -d --build`). DATABASE_URL local: `postgresql://postgres:postgres@localhost:5432/billing_db`.
- admin-service container: subir com `ADMIN_JWT_SECRET=admin-jwt-secret-minimo-32-caracteres-aqui SERVICE_TOKEN=service-token-0123456789 podman compose up -d --build`.
- admin-hub é Vite dev (hot-reload, sem rebuild).
- `SERVICE_TOKEN` compartilhado = `service-token-0123456789`. Login admin: `admin@finwise.local` / `Admin@123456`.
- Migrations aplicadas com `npx prisma migrate deploy` (o repo NÃO usa `migrate dev`).

---

## File Structure

**billing-service**
- Modify: `prisma/schema.prisma` — enum `FeatureType`, model `Feature`, refactor `PlanFeature`.
- Create: `prisma/migrations/20260601100000_add_feature_catalog/migration.sql`
- Modify: `prisma/seed.ts` — semear catálogo + ligar planos por `featureId`.
- Modify: `src/modules/billing/billing.service.ts` — join `Feature.key` em `listPlans`, `fetchFromDb`, `applyFamilyAccess`.
- Modify: `src/modules/internal-admin/internal-admin-plans.service.ts` — `serializePlan` + `replacePlanFeatures` por `featureId`.
- Modify: `src/modules/internal-admin/internal-admin-plans.schema.ts` — `planFeaturesBodySchema` + features no `planResponseSchema`.
- Create: `src/modules/internal-admin/internal-admin-features.schema.ts`
- Create: `src/modules/internal-admin/internal-admin-features.service.ts`
- Create: `src/modules/internal-admin/internal-admin-features.routes.ts`
- Modify: `src/modules/internal-admin/internal-admin.routes.ts` — registrar features.

**admin-service**
- Modify: `src/lib/billing-client.ts` — `Feature` interface + `featuresClient` + payload de plan features.
- Create: `src/modules/features/features.schema.ts`
- Create: `src/modules/features/features.service.ts`
- Create: `src/modules/features/features.controller.ts`
- Create: `src/modules/features/features.routes.ts`
- Modify: `src/app.ts` — registrar `featuresRoutes`.
- Modify: `src/modules/plans/plans.schema.ts` — `planFeaturesSchema` por `featureId`.

**admin-hub**
- Create: `src/hooks/useFeatures.ts`
- Modify: `src/hooks/usePlans.ts` — tipos de feature + payload `useReplacePlanFeatures`.
- Create: `src/pages/Features.tsx`
- Modify: `src/pages/PlanFeatures.tsx` — matriz sobre o catálogo.
- Modify: `src/App.tsx` — rota `/features`.
- Modify: `src/components/layout/AdminShell.tsx` — link de navegação.

---

## FASE A — billing-service

### Task 1: Schema Prisma — catálogo `Feature` + refatorar `PlanFeature`

**Files:**
- Modify: `billing-service/prisma/schema.prisma`

- [ ] **Step 1: Adicionar enum e model, refatorar PlanFeature**

Localizar o model `PlanFeature` (atualmente):
```prisma
model PlanFeature {
  id         String   @id @default(uuid()) @db.Uuid
  planId     String   @db.Uuid @map("plan_id")
  featureKey String   @map("feature_key")
  limit      Int?
  createdAt  DateTime @default(now()) @map("created_at")

  plan Plan @relation(fields: [planId], references: [id], onDelete: Cascade)

  @@unique([planId, featureKey])
  @@index([featureKey])
  @@map("plan_features")
}
```

Substituir por (e adicionar o enum + model `Feature` logo acima dele):
```prisma
enum FeatureType {
  BOOLEAN
  LIMIT
}

model Feature {
  id          String      @id @default(uuid()) @db.Uuid
  key         String      @unique
  label       String
  description String?
  type        FeatureType @default(BOOLEAN)
  unit        String?
  sortOrder   Int         @default(0) @map("sort_order")
  createdAt   DateTime    @default(now()) @map("created_at")
  updatedAt   DateTime    @updatedAt @map("updated_at")

  planFeatures PlanFeature[]

  @@map("features")
}

model PlanFeature {
  id        String   @id @default(uuid()) @db.Uuid
  planId    String   @db.Uuid @map("plan_id")
  featureId String   @db.Uuid @map("feature_id")
  limit     Int?
  createdAt DateTime @default(now()) @map("created_at")

  plan    Plan    @relation(fields: [planId], references: [id], onDelete: Cascade)
  feature Feature @relation(fields: [featureId], references: [id], onDelete: Cascade)

  @@unique([planId, featureId])
  @@index([featureId])
  @@map("plan_features")
}
```

- [ ] **Step 2: Verificar que o schema é válido**

Run: `cd billing-service && npx prisma validate`
Expected: `The schema at prisma\schema.prisma is valid 🚀`

- [ ] **Step 3: Commit**

```bash
git add billing-service/prisma/schema.prisma
git commit -m "feat(billing): add Feature catalog model, refactor PlanFeature to featureId"
```

---

### Task 2: Migration SQL (criar catálogo, semear, backfill, remover feature_key)

**Files:**
- Create: `billing-service/prisma/migrations/20260601100000_add_feature_catalog/migration.sql`

- [ ] **Step 1: Escrever a migration**

```sql
-- Enum de tipo de feature
CREATE TYPE "FeatureType" AS ENUM ('BOOLEAN', 'LIMIT');

-- Catálogo mestre de features
CREATE TABLE "features" (
    "id"          UUID NOT NULL,
    "key"         TEXT NOT NULL,
    "label"       TEXT NOT NULL,
    "description" TEXT,
    "type"        "FeatureType" NOT NULL DEFAULT 'BOOLEAN',
    "unit"        TEXT,
    "sort_order"  INTEGER NOT NULL DEFAULT 0,
    "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "features_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "features_key_key" ON "features"("key");

-- Semear o catálogo a partir das 6 keys atuais (UUIDs fixos para backfill determinístico)
INSERT INTO "features" ("id","key","label","description","type","unit","sort_order") VALUES
  ('f0000000-0000-4000-8000-000000000001','transactions_per_month','Transações por mês',NULL,'LIMIT','transações/mês',1),
  ('f0000000-0000-4000-8000-000000000002','budgets_active','Orçamentos ativos',NULL,'LIMIT','orçamentos',2),
  ('f0000000-0000-4000-8000-000000000003','ai_categorization','Categorização e insights com IA',NULL,'BOOLEAN',NULL,3),
  ('f0000000-0000-4000-8000-000000000004','invoice_parsing','Importação de PDF/CSV',NULL,'BOOLEAN',NULL,4),
  ('f0000000-0000-4000-8000-000000000005','advanced_analytics','Análises avançadas (50-30-20)',NULL,'BOOLEAN',NULL,5),
  ('f0000000-0000-4000-8000-000000000006','family_members','Membros da família',NULL,'LIMIT','membros',6);

-- Adicionar feature_id (nullable temporário para backfill)
ALTER TABLE "plan_features" ADD COLUMN "feature_id" UUID;

-- Backfill: ligar plan_features.feature_key → features.id
UPDATE "plan_features" pf
SET "feature_id" = f."id"
FROM "features" f
WHERE f."key" = pf."feature_key";

-- Remover linhas órfãs (feature_key que não existe no catálogo — não deveria haver)
DELETE FROM "plan_features" WHERE "feature_id" IS NULL;

-- Remover índices/constraints antigos da feature_key
DROP INDEX IF EXISTS "plan_features_feature_key_idx";
ALTER TABLE "plan_features" DROP CONSTRAINT IF EXISTS "plan_features_plan_id_feature_key_key";

-- Tornar feature_id obrigatório
ALTER TABLE "plan_features" ALTER COLUMN "feature_id" SET NOT NULL;

-- Remover coluna antiga
ALTER TABLE "plan_features" DROP COLUMN "feature_key";

-- Novos índices/constraints
CREATE UNIQUE INDEX "plan_features_plan_id_feature_id_key" ON "plan_features"("plan_id","feature_id");
CREATE INDEX "plan_features_feature_id_idx" ON "plan_features"("feature_id");

-- FK para o catálogo
ALTER TABLE "plan_features" ADD CONSTRAINT "plan_features_feature_id_fkey"
  FOREIGN KEY ("feature_id") REFERENCES "features"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

- [ ] **Step 2: Aplicar a migration**

Run: `cd billing-service && DATABASE_URL=postgresql://postgres:postgres@localhost:5432/billing_db npx prisma migrate deploy`
Expected: termina com `All migrations have been successfully applied.`

- [ ] **Step 3: Regenerar o Prisma Client**

Run: `cd billing-service && DATABASE_URL=postgresql://postgres:postgres@localhost:5432/billing_db npx prisma generate`
Expected: `Generated Prisma Client`

- [ ] **Step 4: Verificar o backfill**

Run: `podman exec financas-postgres psql -U postgres -d billing_db -c "SELECT p.type, f.key, pf.limit FROM plan_features pf JOIN plans p ON p.id=pf.plan_id JOIN features f ON f.id=pf.feature_id ORDER BY p.type, f.key;"`
Expected: lista as features de cada plano (FREE com transactions_per_month=50, budgets_active=3; PRO/FAMILY com as demais).

- [ ] **Step 5: Commit**

```bash
git add billing-service/prisma/migrations/20260601100000_add_feature_catalog
git commit -m "feat(billing): migration for feature catalog + plan_features backfill"
```

---

### Task 3: Atualizar paths de leitura do billing (join Feature.key)

**Files:**
- Modify: `billing-service/src/modules/billing/billing.service.ts`

- [ ] **Step 1: `listPlans` — incluir feature e mapear `feature.key`**

Localizar em `listPlans` o `include: { features: true }` e o `.map`. Trocar o include por:
```ts
      include: { features: { include: { feature: true } } },
```
E o trecho que monta `features`:
```ts
      features: plan.features.map((feature) => ({
        featureKey: feature.featureKey,
        limit: feature.limit,
      })),
```
por:
```ts
      features: plan.features.map((pf) => ({
        featureKey: pf.feature.key,
        limit: pf.limit,
      })),
```

- [ ] **Step 2: `fetchFromDb` — include + map**

Localizar dentro de `fetchFromDb` o `include: { plan: { include: { features: true } } }` e trocar por:
```ts
      include: {
        plan: {
          include: {
            features: { include: { feature: true } },
          },
        },
      },
```
E o map (linha ~551):
```ts
      features: subscription.plan.features.map((feature) => ({
        featureKey: feature.featureKey,
        limit: feature.limit,
      })),
```
por:
```ts
      features: subscription.plan.features.map((pf) => ({
        featureKey: pf.feature.key,
        limit: pf.limit,
      })),
```

- [ ] **Step 3: `applyFamilyAccess` — include + filter + map**

Localizar `ownerSubscription` include `plan: { include: { features: true } }` e trocar por `plan: { include: { features: { include: { feature: true } } } }`.
E o trecho:
```ts
      features: ownerSubscription.plan.features
        .filter((feature) => feature.featureKey !== 'family_members')
        .map((feature) => ({
          featureKey: feature.featureKey,
          limit: feature.limit,
        })),
```
por:
```ts
      features: ownerSubscription.plan.features
        .filter((pf) => pf.feature.key !== 'family_members')
        .map((pf) => ({
          featureKey: pf.feature.key,
          limit: pf.limit,
        })),
```

- [ ] **Step 4: Compilar**

Run: `cd billing-service && npm run build`
Expected: `tsc` sem erros (exit 0).

- [ ] **Step 5: Commit**

```bash
git add billing-service/src/modules/billing/billing.service.ts
git commit -m "feat(billing): resolve feature gate keys via Feature catalog join"
```

---

### Task 4: internal-admin-plans — serialize + replacePlanFeatures por featureId

**Files:**
- Modify: `billing-service/src/modules/internal-admin/internal-admin-plans.service.ts`
- Modify: `billing-service/src/modules/internal-admin/internal-admin-plans.schema.ts`

- [ ] **Step 1: Serialize das features do plano com dados do catálogo**

Em `internal-admin-plans.service.ts`, no `serializePlan`, o parâmetro `features` muda de forma. Trocar a tipagem do campo features no parâmetro e o map. Localizar:
```ts
  features: Array<{ id: string; featureKey: string; limit: number | null }>;
```
por:
```ts
  features: Array<{
    featureId: string;
    limit: number | null;
    feature: { key: string; label: string; type: string; unit: string | null };
  }>;
```
E no corpo do retorno, trocar:
```ts
    features: plan.features.map((f) => ({
      id: f.id,
      featureKey: f.featureKey,
      limit: f.limit ?? null,
    })),
```
por:
```ts
    features: plan.features.map((pf) => ({
      featureId: pf.featureId,
      key: pf.feature.key,
      label: pf.feature.label,
      type: pf.feature.type,
      unit: pf.feature.unit,
      limit: pf.limit ?? null,
    })),
```

- [ ] **Step 2: Todos os `include: { features: true }` deste service viram join**

Em `internal-admin-plans.service.ts`, substituir TODAS as ocorrências de `include: { features: true }` por:
```ts
include: { features: { include: { feature: true } } },
```
(São 4: em `listPlans`, `getPlanById`, `createPlan`, `updatePlan`, e dentro do `$transaction` de `replacePlanFeatures`.)

- [ ] **Step 3: `replacePlanFeatures` por featureId**

Localizar a assinatura e corpo:
```ts
  async replacePlanFeatures(id: string, features: Array<{ featureKey: string; limit?: number }>) {
```
Trocar a assinatura por:
```ts
  async replacePlanFeatures(id: string, features: Array<{ featureId: string; limit?: number | null }>) {
```
E dentro do `$transaction`, o `createMany`:
```ts
      await tx.planFeature.createMany({
        data: features.map((f) => ({
          planId: id,
          featureKey: f.featureKey,
          limit: f.limit ?? null,
        })),
      });
```
por:
```ts
      await tx.planFeature.createMany({
        data: features.map((f) => ({
          planId: id,
          featureId: f.featureId,
          limit: f.limit ?? null,
        })),
      });
```

- [ ] **Step 4: Schema Zod — body e response**

Em `internal-admin-plans.schema.ts`, trocar `planFeaturesBodySchema`:
```ts
export const planFeaturesBodySchema = z.object({
  features: z.array(z.object({
    featureKey: z.string().min(1),
    limit: z.number().int().nonnegative().optional(),
  })).min(1),
});
```
por:
```ts
export const planFeaturesBodySchema = z.object({
  features: z.array(z.object({
    featureId: z.string().uuid(),
    limit: z.number().int().nonnegative().nullable().optional(),
  })),
});
```
(Nota: removido o `.min(1)` — um plano pode ter zero features.)

E trocar `planFeatureResponseSchema`:
```ts
export const planFeatureResponseSchema = z.object({
  id: z.string().uuid(),
  featureKey: z.string(),
  limit: z.number().nullable(),
});
```
por:
```ts
export const planFeatureResponseSchema = z.object({
  featureId: z.string().uuid(),
  key: z.string(),
  label: z.string(),
  type: z.enum(['BOOLEAN', 'LIMIT']),
  unit: z.string().nullable(),
  limit: z.number().nullable(),
});
```

- [ ] **Step 5: Compilar**

Run: `cd billing-service && npm run build`
Expected: exit 0 (pode haver erro em `internal-admin.service.test.ts` — será tratado na Task 7; se o build de produção excluir testes, passa).

- [ ] **Step 6: Commit**

```bash
git add billing-service/src/modules/internal-admin/internal-admin-plans.service.ts billing-service/src/modules/internal-admin/internal-admin-plans.schema.ts
git commit -m "feat(billing): plan features by featureId with catalog data"
```

---

### Task 5: Novo módulo internal-admin-features (CRUD do catálogo)

**Files:**
- Create: `billing-service/src/modules/internal-admin/internal-admin-features.schema.ts`
- Create: `billing-service/src/modules/internal-admin/internal-admin-features.service.ts`
- Create: `billing-service/src/modules/internal-admin/internal-admin-features.routes.ts`
- Modify: `billing-service/src/modules/internal-admin/internal-admin.routes.ts`

- [ ] **Step 1: Schema**

Criar `internal-admin-features.schema.ts`:
```ts
import { z } from 'zod';

export const featureTypeEnum = z.enum(['BOOLEAN', 'LIMIT']);

export const featureIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const createFeatureBodySchema = z.object({
  key: z.string().min(1).max(60).regex(/^[a-z0-9_]+$/, 'Use apenas minúsculas, números e _'),
  label: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  type: featureTypeEnum.default('BOOLEAN'),
  unit: z.string().max(40).optional(),
  sortOrder: z.number().int().nonnegative().optional(),
});

export const updateFeatureBodySchema = z.object({
  key: z.string().min(1).max(60).regex(/^[a-z0-9_]+$/).optional(),
  label: z.string().min(1).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  type: featureTypeEnum.optional(),
  unit: z.string().max(40).nullable().optional(),
  sortOrder: z.number().int().nonnegative().optional(),
});

export const featureResponseSchema = z.object({
  id: z.string().uuid(),
  key: z.string(),
  label: z.string(),
  description: z.string().nullable(),
  type: featureTypeEnum,
  unit: z.string().nullable(),
  sortOrder: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const featuresListResponseSchema = z.array(featureResponseSchema);
```

- [ ] **Step 2: Service**

Criar `internal-admin-features.service.ts`:
```ts
import { FeatureType } from '@prisma/client';
import { prisma } from '../../lib/prisma';

function serializeFeature(f: {
  id: string; key: string; label: string; description: string | null;
  type: FeatureType; unit: string | null; sortOrder: number;
  createdAt: Date; updatedAt: Date;
}) {
  return {
    id: f.id,
    key: f.key,
    label: f.label,
    description: f.description,
    type: f.type,
    unit: f.unit,
    sortOrder: f.sortOrder,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
  };
}

export class InternalAdminFeaturesService {
  async list() {
    const features = await prisma.feature.findMany({ orderBy: { sortOrder: 'asc' } });
    return features.map(serializeFeature);
  }

  async create(data: {
    key: string; label: string; description?: string;
    type: FeatureType; unit?: string; sortOrder?: number;
  }) {
    const existing = await prisma.feature.findUnique({ where: { key: data.key } });
    if (existing) {
      throw Object.assign(new Error('Já existe uma feature com essa key.'), { statusCode: 409 });
    }
    const feature = await prisma.feature.create({
      data: {
        key: data.key,
        label: data.label,
        description: data.description ?? null,
        type: data.type,
        unit: data.unit ?? null,
        sortOrder: data.sortOrder ?? 0,
      },
    });
    return serializeFeature(feature);
  }

  async update(id: string, data: {
    key?: string; label?: string; description?: string | null;
    type?: FeatureType; unit?: string | null; sortOrder?: number;
  }) {
    const existing = await prisma.feature.findUnique({ where: { id } });
    if (!existing) {
      throw Object.assign(new Error('Feature não encontrada.'), { statusCode: 404 });
    }
    if (data.key && data.key !== existing.key) {
      const dup = await prisma.feature.findUnique({ where: { key: data.key } });
      if (dup) throw Object.assign(new Error('Já existe uma feature com essa key.'), { statusCode: 409 });
    }
    const feature = await prisma.feature.update({
      where: { id },
      data: {
        ...(data.key !== undefined && { key: data.key }),
        ...(data.label !== undefined && { label: data.label }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.type !== undefined && { type: data.type }),
        ...(data.unit !== undefined && { unit: data.unit }),
        ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),
      },
    });
    return serializeFeature(feature);
  }

  async remove(id: string) {
    const existing = await prisma.feature.findUnique({ where: { id } });
    if (!existing) {
      throw Object.assign(new Error('Feature não encontrada.'), { statusCode: 404 });
    }
    // Cascade remove os vínculos PlanFeature automaticamente (onDelete: Cascade)
    await prisma.feature.delete({ where: { id } });
  }
}

export const internalAdminFeaturesService = new InternalAdminFeaturesService();
```

- [ ] **Step 3: Routes**

Criar `internal-admin-features.routes.ts`:
```ts
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { internalAdminFeaturesService } from './internal-admin-features.service';
import {
  createFeatureBodySchema,
  updateFeatureBodySchema,
  featureIdParamsSchema,
  featureResponseSchema,
  featuresListResponseSchema,
} from './internal-admin-features.schema';

export async function internalAdminFeaturesRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/features', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Listar catálogo de features',
      response: { 200: featuresListResponseSchema },
    },
    preHandler: [verifyServiceToken],
  }, async (_request, reply) => {
    const features = await internalAdminFeaturesService.list();
    return reply.send(features);
  });

  typedApp.post('/features', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Criar feature no catálogo',
      body: createFeatureBodySchema,
      response: { 201: featureResponseSchema, 409: z.object({ message: z.string() }) },
    },
    preHandler: [verifyServiceToken],
  }, async (request, reply) => {
    const feature = await internalAdminFeaturesService.create(request.body);
    return reply.status(201).send(feature);
  });

  typedApp.put('/features/:id', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Atualizar feature do catálogo',
      params: featureIdParamsSchema,
      body: updateFeatureBodySchema,
      response: {
        200: featureResponseSchema,
        404: z.object({ message: z.string() }),
        409: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken],
  }, async (request, reply) => {
    const feature = await internalAdminFeaturesService.update(request.params.id, request.body);
    return reply.send(feature);
  });

  typedApp.delete('/features/:id', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Excluir feature do catálogo',
      params: featureIdParamsSchema,
      response: { 204: z.null(), 404: z.object({ message: z.string() }) },
    },
    preHandler: [verifyServiceToken],
  }, async (request, reply) => {
    await internalAdminFeaturesService.remove(request.params.id);
    return reply.status(204).send(null);
  });
}
```

- [ ] **Step 4: Registrar no internal-admin.routes.ts**

Em `internal-admin.routes.ts`, adicionar import e registro:
```ts
import { internalAdminFeaturesRoutes } from './internal-admin-features.routes';
```
e dentro de `internalAdminRoutes`, junto aos demais `app.register(...)`:
```ts
  app.register(internalAdminFeaturesRoutes);
```

- [ ] **Step 5: Compilar**

Run: `cd billing-service && npm run build`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add billing-service/src/modules/internal-admin/internal-admin-features.*.ts billing-service/src/modules/internal-admin/internal-admin.routes.ts
git commit -m "feat(billing): internal-admin CRUD for feature catalog"
```

---

### Task 6: Reescrever o seed (catálogo + vínculos por featureId)

**Files:**
- Modify: `billing-service/prisma/seed.ts`

- [ ] **Step 1: Adicionar upsert do catálogo e ligar planos por featureId**

No `seed.ts`, antes do `main`/dos upserts de plano, adicionar um catálogo determinístico e helper. A função `upsertPlan` deixa de receber `features: [{ featureKey, limit }]` e passa a receber `features: Array<{ key: string; limit: number | null }>`, resolvendo `key → featureId` via catálogo semeado.

Adicionar (após a criação do `prisma`):
```ts
const FEATURE_CATALOG = [
  { id: 'f0000000-0000-4000-8000-000000000001', key: 'transactions_per_month', label: 'Transações por mês', type: 'LIMIT' as const, unit: 'transações/mês', sortOrder: 1 },
  { id: 'f0000000-0000-4000-8000-000000000002', key: 'budgets_active', label: 'Orçamentos ativos', type: 'LIMIT' as const, unit: 'orçamentos', sortOrder: 2 },
  { id: 'f0000000-0000-4000-8000-000000000003', key: 'ai_categorization', label: 'Categorização e insights com IA', type: 'BOOLEAN' as const, unit: null, sortOrder: 3 },
  { id: 'f0000000-0000-4000-8000-000000000004', key: 'invoice_parsing', label: 'Importação de PDF/CSV', type: 'BOOLEAN' as const, unit: null, sortOrder: 4 },
  { id: 'f0000000-0000-4000-8000-000000000005', key: 'advanced_analytics', label: 'Análises avançadas (50-30-20)', type: 'BOOLEAN' as const, unit: null, sortOrder: 5 },
  { id: 'f0000000-0000-4000-8000-000000000006', key: 'family_members', label: 'Membros da família', type: 'LIMIT' as const, unit: 'membros', sortOrder: 6 },
];

async function seedFeatureCatalog() {
  for (const f of FEATURE_CATALOG) {
    await prisma.feature.upsert({
      where: { key: f.key },
      update: { label: f.label, type: f.type, unit: f.unit, sortOrder: f.sortOrder },
      create: { id: f.id, key: f.key, label: f.label, type: f.type, unit: f.unit, sortOrder: f.sortOrder },
    });
  }
}

function featureIdByKey(key: string): string {
  const f = FEATURE_CATALOG.find((c) => c.key === key);
  if (!f) throw new Error(`Feature key não está no catálogo: ${key}`);
  return f.id;
}
```

- [ ] **Step 2: Ajustar `upsertPlan` para ligar por featureId**

Trocar o bloco de features dentro de `upsertPlan`:
```ts
  await prisma.planFeature.deleteMany({ where: { planId: plan.id } });
  await prisma.planFeature.createMany({
    data: params.features.map((f) => ({
      planId: plan.id,
      featureKey: f.featureKey,
      limit: f.limit,
    })),
  });
```
por:
```ts
  await prisma.planFeature.deleteMany({ where: { planId: plan.id } });
  await prisma.planFeature.createMany({
    data: params.features.map((f) => ({
      planId: plan.id,
      featureId: featureIdByKey(f.key),
      limit: f.limit,
    })),
  });
```
E trocar a tipagem do parâmetro `features` na assinatura de `upsertPlan` de `Array<{ featureKey: string; limit: number | null }>` para `Array<{ key: string; limit: number | null }>`.

- [ ] **Step 3: Atualizar as chamadas dos 3 planos**

Em cada `upsertPlan({... features: [...] })`, trocar `featureKey:` por `key:` em todos os itens. (FREE: transactions_per_month=50, budgets_active=3. PRO: as 5 com limit null. FAMILY: as 5 + family_members=4.) O bloco `marketingFeatures` permanece **inalterado**.

- [ ] **Step 4: Chamar `seedFeatureCatalog()` no início do `main`**

No início de `main()`, antes do primeiro `upsertPlan`:
```ts
  await seedFeatureCatalog();
```

- [ ] **Step 5: Rodar o seed**

Run: `cd billing-service && DATABASE_URL=postgresql://postgres:postgres@localhost:5432/billing_db npm run seed`
Expected: `🌱 Seed complete.` e os 3 planos logados.

- [ ] **Step 6: Commit**

```bash
git add billing-service/prisma/seed.ts
git commit -m "feat(billing): seed feature catalog and link plans by featureId"
```

---

### Task 7: Atualizar teste afetado + rebuild do container + smoke

**Files:**
- Modify: `billing-service/src/modules/internal-admin/internal-admin.service.test.ts`

- [ ] **Step 1: Corrigir o teste que referencia featureKey**

Abrir `internal-admin.service.test.ts`, localizar os mocks/asserts que usam `featureKey` em `plan.features` ou em `replacePlanFeatures`. Ajustar para o novo formato: mocks de `prisma.plan.*` devem retornar `features: [{ featureId, limit, feature: { key, label, type, unit } }]`, e chamadas de `replacePlanFeatures` passam `[{ featureId, limit }]`. Rodar o teste para guiar os ajustes (Step 2).

- [ ] **Step 2: Rodar os testes unitários do billing**

Run: `cd billing-service && npm test`
Expected: todos verdes. Se algum asfalha por causa do novo shape de features, ajustar o mock/assert conforme o erro até passar.

- [ ] **Step 3: Build + rebuild do container**

Run:
```bash
cd billing-service && npm run build && podman stop billing-service && podman rm billing-service && podman compose up -d --build
```
Expected: `Container billing-service Started`.

- [ ] **Step 4: Smoke — /plans público ainda traz featureKey via join**

Run: `sleep 5 && curl -s http://localhost:9000/plans | head -c 400`
Expected: JSON com `"features":[{"featureKey":"transactions_per_month","limit":50},...]` no plano FREE.

- [ ] **Step 5: Smoke — catálogo via internal**

Run: `curl -s http://localhost:3003/internal/admin/features -H "X-Service-Token: service-token-0123456789" | head -c 400`
Expected: array com as 6 features (key, label, type, unit, sortOrder).

- [ ] **Step 6: Commit**

```bash
git add billing-service/src/modules/internal-admin/internal-admin.service.test.ts
git commit -m "test(billing): adapt internal-admin tests to feature catalog"
```

---

## FASE B — admin-service (proxy)

### Task 8: billing-client — interface Feature + featuresClient + payload de plan features

**Files:**
- Modify: `admin-service/src/lib/billing-client.ts`

- [ ] **Step 1: Adicionar tipos e métodos do catálogo**

Após a interface `PlanFeature` existente, adicionar:
```ts
export type FeatureType = 'BOOLEAN' | 'LIMIT';
export interface Feature {
  id: string; key: string; label: string; description: string | null;
  type: FeatureType; unit: string | null; sortOrder: number;
  createdAt: string; updatedAt: string;
}
```

No objeto `billingClient`, adicionar os métodos (chamam o billing internal, mesmo helper `call`):
```ts
  // Feature catalog
  listFeatures: (admin?: { id: string; role: string }) =>
    call<Feature[]>('GET', '/features', undefined, admin?.id, admin?.role),
  createFeature: (body: unknown, admin: { id: string; role: string }) =>
    call<Feature>('POST', '/features', body, admin.id, admin.role),
  updateFeature: (id: string, body: unknown, admin: { id: string; role: string }) =>
    call<Feature>('PUT', `/features/${id}`, body, admin.id, admin.role),
  deleteFeature: (id: string, admin: { id: string; role: string }) =>
    call<void>('DELETE', `/features/${id}`, undefined, admin.id, admin.role),
```

- [ ] **Step 2: Atualizar a interface PlanFeature do client**

Localizar `export interface PlanFeature` e trocar por:
```ts
export interface PlanFeature {
  featureId: string; key: string; label: string;
  type: FeatureType; unit: string | null; limit: number | null;
}
```

- [ ] **Step 3: Compilar**

Run: `cd admin-service && npm run build`
Expected: exit 0 (pode acusar erro em `plans.service.test.ts` — tratado na Task 11).

- [ ] **Step 4: Commit**

```bash
git add admin-service/src/lib/billing-client.ts
git commit -m "feat(admin): billing-client feature catalog methods + PlanFeature shape"
```

---

### Task 9: Módulo features (proxy CRUD) no admin-service

**Files:**
- Create: `admin-service/src/modules/features/features.schema.ts`
- Create: `admin-service/src/modules/features/features.service.ts`
- Create: `admin-service/src/modules/features/features.controller.ts`
- Create: `admin-service/src/modules/features/features.routes.ts`
- Modify: `admin-service/src/app.ts`

- [ ] **Step 1: Schema**

Criar `features/features.schema.ts`:
```ts
import { z } from 'zod';

export const createFeatureSchema = z.object({
  key: z.string().min(1).max(60).regex(/^[a-z0-9_]+$/, 'Use apenas minúsculas, números e _'),
  label: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  type: z.enum(['BOOLEAN', 'LIMIT']).default('BOOLEAN'),
  unit: z.string().max(40).optional(),
  sortOrder: z.number().int().nonnegative().optional(),
});

export const updateFeatureSchema = z.object({
  key: z.string().min(1).max(60).regex(/^[a-z0-9_]+$/).optional(),
  label: z.string().min(1).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  type: z.enum(['BOOLEAN', 'LIMIT']).optional(),
  unit: z.string().max(40).nullable().optional(),
  sortOrder: z.number().int().nonnegative().optional(),
});

export const featureIdParamSchema = z.object({ id: z.string().uuid() });

export type CreateFeatureInput = z.infer<typeof createFeatureSchema>;
export type UpdateFeatureInput = z.infer<typeof updateFeatureSchema>;
```

- [ ] **Step 2: Service (com auditoria)**

Criar `features/features.service.ts`:
```ts
import { billingClient } from '../../lib/billing-client';
import { logAdminAction } from '../../lib/audit';
import { CreateFeatureInput, UpdateFeatureInput } from './features.schema';

export class FeaturesService {
  async list(admin: { id: string; role: string }) {
    return billingClient.listFeatures(admin);
  }

  async create(data: CreateFeatureInput, admin: { id: string; role: string }, ipAddress?: string) {
    const feature = await billingClient.createFeature(data, admin);
    await logAdminAction({
      adminId: admin.id, action: 'feature.created', targetType: 'Feature',
      targetId: feature.id, payload: { key: feature.key }, ipAddress,
    });
    return feature;
  }

  async update(id: string, data: UpdateFeatureInput, admin: { id: string; role: string }, ipAddress?: string) {
    const feature = await billingClient.updateFeature(id, data, admin);
    await logAdminAction({
      adminId: admin.id, action: 'feature.updated', targetType: 'Feature',
      targetId: id, payload: data as Record<string, unknown>, ipAddress,
    });
    return feature;
  }

  async remove(id: string, admin: { id: string; role: string }, ipAddress?: string) {
    await billingClient.deleteFeature(id, admin);
    await logAdminAction({
      adminId: admin.id, action: 'feature.deleted', targetType: 'Feature',
      targetId: id, ipAddress,
    });
  }
}

export const featuresService = new FeaturesService();
```

- [ ] **Step 3: Controller**

Criar `features/features.controller.ts`:
```ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { featuresService } from './features.service';
import { CreateFeatureInput, UpdateFeatureInput } from './features.schema';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';

type IdParam = { id: string };

export class FeaturesController {
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const admin = request.user as AdminJwtPayload;
    const features = await featuresService.list({ id: admin.sub, role: admin.role });
    reply.send(features);
  }

  async create(request: FastifyRequest<{ Body: CreateFeatureInput }>, reply: FastifyReply): Promise<void> {
    const admin = request.user as AdminJwtPayload;
    const feature = await featuresService.create(request.body, { id: admin.sub, role: admin.role }, request.ip);
    reply.status(201).send(feature);
  }

  async update(request: FastifyRequest<{ Params: IdParam; Body: UpdateFeatureInput }>, reply: FastifyReply): Promise<void> {
    const admin = request.user as AdminJwtPayload;
    const feature = await featuresService.update(request.params.id, request.body, { id: admin.sub, role: admin.role }, request.ip);
    reply.send(feature);
  }

  async remove(request: FastifyRequest<{ Params: IdParam }>, reply: FastifyReply): Promise<void> {
    const admin = request.user as AdminJwtPayload;
    await featuresService.remove(request.params.id, { id: admin.sub, role: admin.role }, request.ip);
    reply.status(204).send(null);
  }
}

export const featuresController = new FeaturesController();
```

- [ ] **Step 4: Routes**

Criar `features/features.routes.ts`:
```ts
import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { featuresController } from './features.controller';
import { createFeatureSchema, updateFeatureSchema, featureIdParamSchema } from './features.schema';
import { verifyAdminJWT, requireSuperAdmin } from '../../middlewares/verify-admin-jwt';

export async function featuresRoutes(app: FastifyInstance): Promise<void> {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.get('/', {
    preHandler: [verifyAdminJWT],
    schema: { tags: ['Features'], summary: 'Listar catálogo de features', security: [{ bearerAuth: [] }] },
  }, featuresController.list.bind(featuresController));

  server.post('/', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: { tags: ['Features'], summary: 'Criar feature', security: [{ bearerAuth: [] }], body: createFeatureSchema },
  }, featuresController.create.bind(featuresController));

  server.put('/:id', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: { tags: ['Features'], summary: 'Atualizar feature', security: [{ bearerAuth: [] }], params: featureIdParamSchema, body: updateFeatureSchema },
  }, featuresController.update.bind(featuresController));

  server.delete('/:id', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: { tags: ['Features'], summary: 'Excluir feature', security: [{ bearerAuth: [] }], params: featureIdParamSchema },
  }, featuresController.remove.bind(featuresController));
}
```

- [ ] **Step 5: Registrar em app.ts**

Em `admin-service/src/app.ts`, adicionar import junto aos outros:
```ts
import { featuresRoutes } from './modules/features/features.routes';
```
E registrar junto aos demais `app.register`:
```ts
app.register(featuresRoutes, { prefix: '/admin/features' });
```

- [ ] **Step 6: Compilar**

Run: `cd admin-service && npm run build`
Expected: exit 0.

- [ ] **Step 7: Commit**

```bash
git add admin-service/src/modules/features admin-service/src/app.ts
git commit -m "feat(admin): proxy module for feature catalog CRUD"
```

---

### Task 10: plans.schema — features do plano por featureId

**Files:**
- Modify: `admin-service/src/modules/plans/plans.schema.ts`

- [ ] **Step 1: Trocar planFeaturesSchema**

Localizar:
```ts
export const planFeaturesSchema = z.object({
  features: z.array(z.object({
    featureKey: z.string().min(1),
    limit: z.number().int().positive().nullable().optional(),
  })).min(1, 'Pelo menos uma feature obrigatória'),
});
```
Trocar por:
```ts
export const planFeaturesSchema = z.object({
  features: z.array(z.object({
    featureId: z.string().uuid(),
    limit: z.number().int().nonnegative().nullable().optional(),
  })),
});
```

- [ ] **Step 2: Verificar o controller de features do plano**

Abrir `admin-service/src/modules/plans/plans.controller.ts` e confirmar que o handler de "replace features" repassa `request.body.features` ao `billingClient.replacePlanFeatures` sem transformar `featureKey`. Se houver referência a `featureKey`, trocar para repassar o array como está (`{ featureId, limit }`).

- [ ] **Step 3: Compilar**

Run: `cd admin-service && npm run build`
Expected: exit 0.

- [ ] **Step 4: Commit**

```bash
git add admin-service/src/modules/plans/plans.schema.ts admin-service/src/modules/plans/plans.controller.ts
git commit -m "feat(admin): plan features payload by featureId"
```

---

### Task 11: Ajustar testes + rebuild admin-service + smoke

**Files:**
- Modify: `admin-service/src/modules/plans/plans.service.test.ts`

- [ ] **Step 1: Ajustar mocks de features no teste de plans**

Em `plans.service.test.ts`, onde os mocks de plano retornam `features: [{ ... featureKey ... }]` ou onde `replacePlanFeatures` é chamado com `featureKey`, trocar para o novo shape (`featureId`, e nos mocks de resposta `{ featureId, key, label, type, unit, limit }`). Use o erro do `npm test` (Step 2) para guiar.

- [ ] **Step 2: Rodar testes**

Run: `cd admin-service && npm test`
Expected: verdes (ajustar mocks até passar).

- [ ] **Step 3: Build + rebuild do container**

Run:
```bash
cd admin-service && npm run build && podman stop admin-service && podman rm admin-service && ADMIN_JWT_SECRET=admin-jwt-secret-minimo-32-caracteres-aqui SERVICE_TOKEN=service-token-0123456789 podman compose up -d --build
```
Expected: `Container admin-service Started`.

- [ ] **Step 4: Smoke — catálogo via admin**

Run:
```bash
sleep 5 && TOKEN=$(curl -s -X POST http://localhost:4001/admin/auth/login -H "Content-Type: application/json" -d '{"email":"admin@finwise.local","password":"Admin@123456"}' | grep -o '"accessToken":"[^"]*"' | cut -d'"' -f4) && curl -s http://localhost:4001/admin/features -H "Authorization: Bearer $TOKEN" | head -c 300
```
Expected: array com as 6 features do catálogo.

- [ ] **Step 5: Smoke — plano traz features com catálogo**

Run: `curl -s http://localhost:4001/admin/plans -H "Authorization: Bearer $TOKEN" | head -c 700`
Expected: cada plano com `features:[{"featureId":"...","key":"...","label":"...","type":"...","unit":...,"limit":...}]`.

- [ ] **Step 6: Commit**

```bash
git add admin-service/src/modules/plans/plans.service.test.ts
git commit -m "test(admin): adapt plans tests to feature catalog"
```

---

## FASE C — admin-hub (UI)

### Task 12: Hook useFeatures (catálogo)

**Files:**
- Create: `admin-hub/src/hooks/useFeatures.ts`

- [ ] **Step 1: Criar o hook**

```ts
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export type FeatureType = "BOOLEAN" | "LIMIT";

export interface Feature {
  id: string;
  key: string;
  label: string;
  description: string | null;
  type: FeatureType;
  unit: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type FeatureInput = {
  key: string;
  label: string;
  description?: string;
  type: FeatureType;
  unit?: string;
  sortOrder?: number;
};

export function useFeatures() {
  const { admin } = useAdminAuth();
  return useQuery({
    queryKey: ["features", admin?.id],
    queryFn: () => api.get<Feature[]>("/admin/features"),
    enabled: !!admin,
  });
}

export function useCreateFeature() {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: FeatureInput) => api.post<Feature>("/admin/features", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["features", admin?.id] }),
  });
}

export function useUpdateFeature(id: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: Partial<FeatureInput>) => api.put<Feature>(`/admin/features/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["features", admin?.id] }),
  });
}

export function useDeleteFeature() {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/admin/features/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["features", admin?.id] }),
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add admin-hub/src/hooks/useFeatures.ts
git commit -m "feat(admin-hub): useFeatures catalog hook"
```

---

### Task 13: usePlans — tipos de feature + payload por featureId

**Files:**
- Modify: `admin-hub/src/hooks/usePlans.ts`

- [ ] **Step 1: Trocar a interface PlanFeature e o tipo do replace**

Localizar:
```ts
export interface PlanFeature {
  featureKey: string;
  limit: number | null;
}
```
Trocar por:
```ts
export interface PlanFeature {
  featureId: string;
  key: string;
  label: string;
  type: "BOOLEAN" | "LIMIT";
  unit: string | null;
  limit: number | null;
}
```

Localizar `useReplacePlanFeatures`:
```ts
    mutationFn: (features: PlanFeature[]) =>
      api.put<Plan>(`/admin/plans/${id}/features`, { features }),
```
Trocar o tipo do argumento para o payload mínimo:
```ts
    mutationFn: (features: Array<{ featureId: string; limit: number | null }>) =>
      api.put<Plan>(`/admin/plans/${id}/features`, { features }),
```

- [ ] **Step 2: Compilar o front (typecheck via build)**

Run: `cd admin-hub && npm run build`
Expected: pode falhar em `PlanFeatures.tsx` (será reescrito na Task 15). Se falhar SÓ lá, prossiga; senão corrija o que não for o PlanFeatures.

- [ ] **Step 3: Commit**

```bash
git add admin-hub/src/hooks/usePlans.ts
git commit -m "feat(admin-hub): plan feature types from catalog"
```

---

### Task 14: Página de Catálogo de Features + rota + navegação

**Files:**
- Create: `admin-hub/src/pages/Features.tsx`
- Modify: `admin-hub/src/App.tsx`
- Modify: `admin-hub/src/components/layout/AdminShell.tsx`

- [ ] **Step 1: Criar a página**

```tsx
import { useState } from "react";
import { toast } from "sonner";
import { useFeatures, useCreateFeature, useUpdateFeature, useDeleteFeature, type Feature, type FeatureType } from "@/hooks/useFeatures";
import { RoleGate } from "@/components/layout/RoleGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus, Pencil } from "lucide-react";

function FeatureDialog({ open, onOpenChange, feature }: { open: boolean; onOpenChange: (v: boolean) => void; feature?: Feature }) {
  const createMutation = useCreateFeature();
  const updateMutation = useUpdateFeature(feature?.id ?? "");
  const [key, setKey] = useState(feature?.key ?? "");
  const [label, setLabel] = useState(feature?.label ?? "");
  const [type, setType] = useState<FeatureType>(feature?.type ?? "BOOLEAN");
  const [unit, setUnit] = useState(feature?.unit ?? "");
  const [sortOrder, setSortOrder] = useState(String(feature?.sortOrder ?? 0));

  const handleSave = async () => {
    const payload = { key: key.trim(), label: label.trim(), type, unit: unit.trim() || undefined, sortOrder: Number(sortOrder) || 0 };
    try {
      if (feature) {
        await updateMutation.mutateAsync(payload);
        toast.success("Feature atualizada");
      } else {
        await createMutation.mutateAsync(payload);
        toast.success("Feature criada");
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar feature");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{feature ? "Editar Feature" : "Nova Feature"}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label>Key (identificador do gate)</Label>
            <Input value={key} onChange={e => setKey(e.target.value)} placeholder="ex: ai_categorization" />
          </div>
          <div className="space-y-1">
            <Label>Rótulo</Label>
            <Input value={label} onChange={e => setLabel(e.target.value)} placeholder="ex: Categorização com IA" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Tipo</Label>
              <Select value={type} onValueChange={v => setType(v as FeatureType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="BOOLEAN">Liga/Desliga</SelectItem>
                  <SelectItem value="LIMIT">Numérica (limite)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Unidade (só LIMIT)</Label>
              <Input value={unit} onChange={e => setUnit(e.target.value)} placeholder="transações/mês" disabled={type !== "LIMIT"} />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Ordem</Label>
            <Input type="number" value={sortOrder} onChange={e => setSortOrder(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSave} disabled={createMutation.isPending || updateMutation.isPending || !key.trim() || !label.trim()}>
            {feature ? "Salvar" : "Criar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function FeaturesPage() {
  const { data: features, isLoading } = useFeatures();
  const deleteMutation = useDeleteFeature();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editFeature, setEditFeature] = useState<Feature | undefined>();
  const [deleteFeature, setDeleteFeature] = useState<Feature | undefined>();

  const handleDelete = async () => {
    if (!deleteFeature) return;
    try {
      await deleteMutation.mutateAsync(deleteFeature.id);
      toast.success("Feature excluída");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir");
    }
    setDeleteFeature(undefined);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-heading font-semibold">Catálogo de Features</h1>
        <RoleGate roles={["SUPERADMIN"]}>
          <Button onClick={() => { setEditFeature(undefined); setDialogOpen(true); }} size="sm" className="gap-2">
            <Plus size={16} /> Nova Feature
          </Button>
        </RoleGate>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground text-sm">Carregando...</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Key</TableHead>
              <TableHead>Rótulo</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Unidade</TableHead>
              <TableHead>Ordem</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {features?.map(f => (
              <TableRow key={f.id}>
                <TableCell className="font-mono text-xs">{f.key}</TableCell>
                <TableCell className="text-sm">{f.label}</TableCell>
                <TableCell><Badge variant="outline">{f.type === "LIMIT" ? "Numérica" : "Liga/Desliga"}</Badge></TableCell>
                <TableCell className="text-sm text-muted-foreground">{f.unit ?? "—"}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{f.sortOrder}</TableCell>
                <TableCell>
                  <RoleGate roles={["SUPERADMIN"]}>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" onClick={() => { setEditFeature(f); setDialogOpen(true); }}><Pencil size={13} /></Button>
                      <Button variant="ghost" size="sm" onClick={() => setDeleteFeature(f)} className="text-negative hover:text-negative text-xs">Excluir</Button>
                    </div>
                  </RoleGate>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <RoleGate roles={["SUPERADMIN"]}>
        <FeatureDialog key={editFeature?.id ?? "new"} open={dialogOpen} onOpenChange={setDialogOpen} feature={editFeature} />
      </RoleGate>

      <AlertDialog open={!!deleteFeature} onOpenChange={open => !open && setDeleteFeature(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir feature?</AlertDialogTitle>
            <AlertDialogDescription>
              A feature "{deleteFeature?.label}" ({deleteFeature?.key}) será removida de TODOS os planos. Se houver um gate no backend usando essa key, o acesso passará a ser negado. Confirmar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
```

- [ ] **Step 2: Registrar a rota em App.tsx**

Adicionar o import junto aos demais (`import PlanFeaturesPage ...`):
```tsx
import FeaturesPage from "@/pages/Features";
```
E adicionar a rota junto às outras protegidas (ex.: após a rota `/plans/:id/features`):
```tsx
      <Route
        path="/features"
        element={
          <ProtectedAdminRoute>
            <FeaturesPage />
          </ProtectedAdminRoute>
        }
      />
```

- [ ] **Step 3: Adicionar link na navegação**

Em `admin-hub/src/components/layout/AdminShell.tsx`:

(a) Adicionar `ListChecks` ao import de `lucide-react` (junto a `Package`, `Tag`, etc.):
```tsx
  Package,
  ListChecks,
  Tag,
```

(b) No array `navItems`, inserir o item logo após o de "Planos":
```tsx
  { to: "/plans", icon: Package, label: "Planos", roles: ["SUPERADMIN", "SUPPORT"] },
  { to: "/features", icon: ListChecks, label: "Features", roles: ["SUPERADMIN"] },
  { to: "/promotions", icon: Tag, label: "Promoções", roles: ["SUPERADMIN", "SUPPORT"] },
```
(O `navItems` tem o tipo `{ to; icon: React.ElementType; label; roles }` — o item novo segue exatamente esse formato. `roles: ["SUPERADMIN"]` porque o catálogo é gestão sensível.)

- [ ] **Step 4: Verificar no navegador**

Abrir `http://localhost:8081/features` (admin logado). Esperado: tabela com as 6 features; criar/editar/excluir funcionam (toasts e refetch). Testar criar uma feature `BOOLEAN`, editar o label, e excluir.

- [ ] **Step 5: Commit**

```bash
git add admin-hub/src/pages/Features.tsx admin-hub/src/App.tsx admin-hub/src/components/layout/AdminShell.tsx
git commit -m "feat(admin-hub): feature catalog page + nav + route"
```

---

### Task 15: Reescrever PlanFeatures como matriz sobre o catálogo

**Files:**
- Modify: `admin-hub/src/pages/PlanFeatures.tsx`

- [ ] **Step 1: Reescrever a página**

```tsx
import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { usePlan, useReplacePlanFeatures } from "@/hooks/usePlans";
import { useFeatures } from "@/hooks/useFeatures";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ArrowLeft, Save } from "lucide-react";

type Row = { featureId: string; enabled: boolean; limit: number | null };

export default function PlanFeaturesPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: plan, isLoading: planLoading } = usePlan(id!);
  const { data: catalog, isLoading: catalogLoading } = useFeatures();
  const replaceMutation = useReplacePlanFeatures(id!);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Inicializa as linhas a partir do catálogo + features atuais do plano
  useEffect(() => {
    if (!catalog || !plan) return;
    const current = new Map(plan.features.map(f => [f.featureId, f]));
    const next: Record<string, Row> = {};
    for (const feat of catalog) {
      const existing = current.get(feat.id);
      next[feat.id] = {
        featureId: feat.id,
        enabled: !!existing,
        limit: existing?.limit ?? null,
      };
    }
    setRows(next);
  }, [catalog, plan]);

  const toggle = (featureId: string, enabled: boolean) =>
    setRows(r => ({ ...r, [featureId]: { ...r[featureId], enabled } }));

  const setLimit = (featureId: string, value: string) =>
    setRows(r => ({ ...r, [featureId]: { ...r[featureId], limit: value === "" ? null : Number(value) } }));

  const handleSave = async () => {
    const features = Object.values(rows)
      .filter(r => r.enabled)
      .map(r => ({ featureId: r.featureId, limit: r.limit }));
    try {
      await replaceMutation.mutateAsync(features);
      toast.success("Features do plano atualizadas");
      setConfirmOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar features");
    }
  };

  if (planLoading || catalogLoading) return <p className="text-muted-foreground text-sm p-6">Carregando...</p>;
  if (!plan) return <p className="text-muted-foreground text-sm p-6">Plano não encontrado.</p>;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => navigate("/plans")}><ArrowLeft size={16} /></Button>
        <div>
          <h1 className="text-2xl font-heading font-semibold">Features — {plan.name}</h1>
          <p className="text-sm text-muted-foreground">Selecione as features do catálogo que este plano oferece</p>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Catálogo</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {catalog?.map(feat => {
            const row = rows[feat.id];
            if (!row) return null;
            return (
              <div key={feat.id} className="flex items-center gap-3 border-b border-border pb-3 last:border-0">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border shrink-0"
                  checked={row.enabled}
                  onChange={e => toggle(feat.id, e.target.checked)}
                />
                <div className="flex-1">
                  <p className="text-sm font-medium">{feat.label}</p>
                  <p className="text-xs font-mono text-muted-foreground">{feat.key}</p>
                </div>
                {feat.type === "LIMIT" && (
                  <div className="w-40">
                    <Input
                      type="number"
                      value={row.limit ?? ""}
                      onChange={e => setLimit(feat.id, e.target.value)}
                      placeholder={`∞ ${feat.unit ?? ""}`}
                      disabled={!row.enabled}
                    />
                  </div>
                )}
              </div>
            );
          })}
          {(!catalog || catalog.length === 0) && (
            <p className="text-sm text-muted-foreground">Nenhuma feature no catálogo. Crie features na página "Features".</p>
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={() => setConfirmOpen(true)} className="gap-2" disabled={replaceMutation.isPending}>
          <Save size={16} /> Salvar Features
        </Button>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Salvar features do plano?</AlertDialogTitle>
            <AlertDialogDescription>
              As features marcadas substituem atomicamente as features atuais do plano {plan.name}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleSave}>Confirmar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck via build**

Run: `cd admin-hub && npm run build`
Expected: exit 0 (sem erros agora que PlanFeatures usa o novo shape).

- [ ] **Step 3: Verificar no navegador**

Abrir `http://localhost:8081/plans` → num plano clicar em "Features". Esperado: matriz com as 6 features do catálogo, checkboxes refletindo o estado atual do plano, campo de limite só nas LIMIT. Marcar/desmarcar + ajustar limite + Salvar → toast de sucesso.

- [ ] **Step 4: Smoke — persistência**

Run:
```bash
TOKEN=$(curl -s -X POST http://localhost:4001/admin/auth/login -H "Content-Type: application/json" -d '{"email":"admin@finwise.local","password":"Admin@123456"}' | grep -o '"accessToken":"[^"]*"' | cut -d'"' -f4) && curl -s http://localhost:9000/plans | head -c 300
```
Expected: o `/plans` público reflete as features salvas (via featureKey, gates intactos).

- [ ] **Step 5: Commit**

```bash
git add admin-hub/src/pages/PlanFeatures.tsx
git commit -m "feat(admin-hub): plan features editor as catalog matrix"
```

---

## Verificação final (regressão dos gates)

- [ ] **Gate de IA continua válido para plano sem a feature**

Run:
```bash
TOKEN=$(curl -s -X POST http://localhost:9000/auth/login -H "Content-Type: application/json" -d '{"email":"teste2@teste.com","password":"Senha@123456"}' | grep -o '"token":"[^"]*"' | cut -d'"' -f4) && curl -s -w "\nHTTP %{http_code}" -X POST http://localhost:9000/ai-insights/generate -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{}'
```
Expected: `HTTP 402` (usuário FREE sem `ai_categorization`) — confirma que o gate por key segue funcionando após a migração.

- [ ] **Catálogo + plano end-to-end no portal**: criar uma feature nova no catálogo, abrir um plano, marcá-la, salvar, e confirmar que aparece no `/admin/plans`.

---

## Notas de execução

- **Ordem obrigatória:** Fase A → B → C. Billing precisa estar migrado/seedado e no ar antes do admin-service e do admin-hub.
- **Rebuild de containers:** billing-service e admin-service rodam em container (rebuild a cada mudança). admin-hub é Vite dev (hot-reload).
- **Sem git:** o diretório raiz não é repo git neste ambiente; os passos de `git commit` ficam como marcação lógica de unidade de trabalho. Se o repositório for inicializado, executá-los normalmente.
- **`marketingFeatures` e finwise-hub:** não tocar. Qualquer alteração neles está fora do escopo deste plano.
