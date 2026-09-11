# Subcategorias de Sistema e Produtos de Instituição — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir subcategorias de usuário sob categorias de sistema e múltiplos produtos tipados por instituição (empresa → produtos).

**Architecture:** Backend: novo model `InstitutionProduct` + 3 endpoints de produto; remove `type` de `Institution`. Frontend: `useInstitutions` atualizado com hooks de produto; `CategoryPanel` exibe subcategorias sob categorias de sistema; `InstitutionPanel` redesenhado com seleção empresa/produto.

**Tech Stack:** Fastify, Prisma, PostgreSQL, React 18, TanStack Query v5, shadcn/Radix UI, Vitest, Jest.

---

## Arquivos modificados / criados

| Arquivo | Ação |
|---|---|
| `backend/prisma/schema.prisma` | Modificar Institution (remove type), adicionar InstitutionProduct |
| `backend/prisma/migrations/20260519000000_.../migration.sql` | Criar nova migração |
| `backend/src/modules/institutions/institution.schema.ts` | Remove type de create/update; add product schemas |
| `backend/src/modules/institutions/institution.service.ts` | findAll com include; + createProduct, updateProduct, deleteProduct |
| `backend/src/modules/institutions/institution.controller.ts` | + createProduct, updateProduct, deleteProduct handlers |
| `backend/src/modules/institutions/institution.routes.ts` | + 3 rotas de produto |
| `backend/src/modules/institutions/institution.service.test.ts` | Atualizar + testes de produto |
| `backend/src/modules/institutions/institution.controller.test.ts` | Atualizar + testes de produto |
| `src/hooks/useInstitutions.ts` | Nova interface; + useCreateProduct, useUpdateProduct, useDeleteProduct |
| `src/components/settings/CategoryPanel.tsx` | Select pai com sistema; subcategorias sob categoria de sistema |
| `src/components/settings/InstitutionPanel.tsx` | Reescrita completa: empresa + produtos |
| `src/test/hooks/useInstitutions.test.ts` | Atualizar + testes de produto |
| `src/test/components/settings/PersonalizacaoTab.test.tsx` | Atualizar mocks |

---

## Task 1: Backend — schema Prisma + migração

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20260519000000_add_institution_products/migration.sql`

- [ ] **Step 1: Atualizar schema.prisma**

Localizar o model `Institution` e substituir por:

```prisma
model Institution {
  id        String               @id @default(uuid())
  userId    String
  name      String
  sigla     String
  color     String
  createdAt DateTime             @default(now())
  updatedAt DateTime             @updatedAt
  user      User                 @relation(fields: [userId], references: [id], onDelete: Cascade)
  products  InstitutionProduct[]
  @@unique([name, userId])
  @@map("institutions")
}

model InstitutionProduct {
  id            String      @id @default(uuid())
  institutionId String
  type          String
  nickname      String?
  createdAt     DateTime    @default(now())
  updatedAt     DateTime    @updatedAt
  institution   Institution @relation(fields: [institutionId], references: [id], onDelete: Cascade)
  @@map("institution_products")
}
```

No model `User`, a relação `institutions Institution[]` já existe — nenhuma mudança necessária.

- [ ] **Step 2: Criar o diretório e o arquivo de migração**

```powershell
New-Item -ItemType Directory -Path "backend\prisma\migrations\20260519000000_add_institution_products" -Force
```

Criar `backend/prisma/migrations/20260519000000_add_institution_products/migration.sql`:

```sql
-- Remove type column from institutions
ALTER TABLE institutions DROP COLUMN "type";

-- Create institution_products table
CREATE TABLE institution_products (
  id               TEXT NOT NULL,
  institution_id   TEXT NOT NULL,
  type             VARCHAR(20) NOT NULL,
  nickname         VARCHAR(100),
  created_at       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT institution_products_pkey PRIMARY KEY (id),
  CONSTRAINT institution_products_institution_id_fkey
    FOREIGN KEY (institution_id) REFERENCES institutions(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);
```

- [ ] **Step 3: Gerar o Prisma client**

```powershell
cd backend; npx.cmd prisma generate
```

Esperado: `✔ Generated Prisma Client`.

- [ ] **Step 4: Aplicar a migração (banco de desenvolvimento)**

```powershell
npx.cmd prisma migrate deploy
```

Esperado: `1 migration applied`.

- [ ] **Step 5: Commit**

```powershell
git add backend/prisma/schema.prisma backend/prisma/migrations/
git commit -m "feat(backend): add InstitutionProduct model, remove type from Institution"
```

---

## Task 2: Backend — atualizar institution.schema.ts

**Files:**
- Modify: `backend/src/modules/institutions/institution.schema.ts`

- [ ] **Step 1: Substituir o conteúdo completo do arquivo**

```typescript
import { z } from 'zod';

export const institutionParamsSchema = z.object({
  id: z.string().uuid(),
});

export const productParamsSchema = z.object({
  id: z.string().uuid(),
  productId: z.string().uuid(),
});

export const createInstitutionSchema = z.object({
  name: z.string().min(1).max(100).describe('Nome da instituição'),
  sigla: z.string().min(1).max(3).describe('Sigla exibida no avatar (máx 3 chars)'),
  color: z.string().min(1).max(20).describe('Cor do avatar (ex: #6366f1)'),
});

export const updateInstitutionSchema = createInstitutionSchema.partial();

export const createProductSchema = z.object({
  type: z.enum(['bank', 'broker', 'credit_card', 'insurance', 'other']),
  nickname: z.string().max(100).optional(),
});

export const updateProductSchema = createProductSchema.partial();
```

- [ ] **Step 2: Verificar compilação TypeScript**

```powershell
cd backend; npx.cmd tsc --noEmit
```

Esperado: sem erros.

---

## Task 3: Backend — atualizar institution.service.ts

**Files:**
- Modify: `backend/src/modules/institutions/institution.service.ts`

- [ ] **Step 1: Substituir o conteúdo completo do arquivo**

```typescript
import { prisma } from '../../lib/prisma';

export class InstitutionService {
  async findAll(userId: string) {
    return prisma.institution.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      include: { products: { orderBy: { createdAt: 'asc' } } },
    });
  }

  async create(data: { name: string; sigla: string; color: string }, userId: string) {
    return prisma.institution.create({
      data: { ...data, userId },
      include: { products: true },
    });
  }

  async update(id: string, data: { name?: string; sigla?: string; color?: string }, userId: string) {
    return prisma.institution.update({
      where: { id, userId },
      data,
      include: { products: true },
    });
  }

  async delete(id: string, userId: string) {
    const institution = await prisma.institution.findFirst({ where: { id, userId } });
    if (!institution) return { notFound: true } as const;
    await prisma.institution.delete({ where: { id } });
    return { ok: true } as const;
  }

  async createProduct(institutionId: string, data: { type: string; nickname?: string }, userId: string) {
    const institution = await prisma.institution.findFirst({ where: { id: institutionId, userId } });
    if (!institution) return { notFound: true } as const;
    const product = await prisma.institutionProduct.create({
      data: { institutionId, type: data.type, nickname: data.nickname ?? null },
    });
    return { ok: true, product } as const;
  }

  async updateProduct(institutionId: string, productId: string, data: { type?: string; nickname?: string }, userId: string) {
    const institution = await prisma.institution.findFirst({ where: { id: institutionId, userId } });
    if (!institution) return { notFound: true } as const;
    try {
      const product = await prisma.institutionProduct.update({
        where: { id: productId, institutionId },
        data,
      });
      return { ok: true, product } as const;
    } catch (err: any) {
      if (err?.code === 'P2025') return { notFound: true } as const;
      throw err;
    }
  }

  async deleteProduct(institutionId: string, productId: string, userId: string) {
    const institution = await prisma.institution.findFirst({ where: { id: institutionId, userId } });
    if (!institution) return { notFound: true } as const;
    try {
      await prisma.institutionProduct.delete({ where: { id: productId, institutionId } });
      return { ok: true } as const;
    } catch (err: any) {
      if (err?.code === 'P2025') return { notFound: true } as const;
      throw err;
    }
  }
}
```

- [ ] **Step 2: Verificar compilação**

```powershell
npx.cmd tsc --noEmit
```

---

## Task 4: Backend — atualizar institution.controller.ts e institution.routes.ts

**Files:**
- Modify: `backend/src/modules/institutions/institution.controller.ts`
- Modify: `backend/src/modules/institutions/institution.routes.ts`

- [ ] **Step 1: Substituir institution.controller.ts**

```typescript
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { InstitutionService } from './institution.service';
import {
  createInstitutionSchema,
  createProductSchema,
  institutionParamsSchema,
  productParamsSchema,
  updateInstitutionSchema,
  updateProductSchema,
} from './institution.schema';

const service = new InstitutionService();

export class InstitutionController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const institutions = await service.findAll(userId);
    return reply.send(institutions);
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof createInstitutionSchema> }>,
    reply: FastifyReply
  ) {
    const body = createInstitutionSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };
    try {
      const institution = await service.create(body, userId);
      return reply.status(201).send(institution);
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return reply.status(409).send({ message: 'Já existe uma instituição com esse nome' });
      }
      throw err;
    }
  }

  static async update(
    request: FastifyRequest<{ Params: z.infer<typeof institutionParamsSchema>; Body: z.infer<typeof updateInstitutionSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = institutionParamsSchema.parse(request.params);
    const body = updateInstitutionSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };
    try {
      const institution = await service.update(id, body, userId);
      return reply.send(institution);
    } catch (err: any) {
      if (err?.code === 'P2025') {
        return reply.status(404).send({ message: 'Instituição não encontrada' });
      }
      if (err?.code === 'P2002') {
        return reply.status(409).send({ message: 'Já existe uma instituição com esse nome' });
      }
      throw err;
    }
  }

  static async delete(
    request: FastifyRequest<{ Params: z.infer<typeof institutionParamsSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = institutionParamsSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };
    const result = await service.delete(id, userId);
    if ('notFound' in result) return reply.status(404).send({ message: 'Instituição não encontrada' });
    return reply.status(204).send();
  }

  static async createProduct(
    request: FastifyRequest<{ Params: z.infer<typeof institutionParamsSchema>; Body: z.infer<typeof createProductSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = institutionParamsSchema.parse(request.params);
    const body = createProductSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };
    const result = await service.createProduct(id, body, userId);
    if ('notFound' in result) return reply.status(404).send({ message: 'Instituição não encontrada' });
    return reply.status(201).send(result.product);
  }

  static async updateProduct(
    request: FastifyRequest<{ Params: z.infer<typeof productParamsSchema>; Body: z.infer<typeof updateProductSchema> }>,
    reply: FastifyReply
  ) {
    const { id, productId } = productParamsSchema.parse(request.params);
    const body = updateProductSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };
    const result = await service.updateProduct(id, productId, body, userId);
    if ('notFound' in result) return reply.status(404).send({ message: 'Produto não encontrado' });
    return reply.send(result.product);
  }

  static async deleteProduct(
    request: FastifyRequest<{ Params: z.infer<typeof productParamsSchema> }>,
    reply: FastifyReply
  ) {
    const { id, productId } = productParamsSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };
    const result = await service.deleteProduct(id, productId, userId);
    if ('notFound' in result) return reply.status(404).send({ message: 'Produto não encontrado' });
    return reply.status(204).send();
  }
}
```

- [ ] **Step 2: Atualizar institution.routes.ts — adicionar rotas de produto**

Localizar o arquivo e adicionar as três rotas antes do fechamento do plugin:

```typescript
// Adicionar após as rotas existentes (DELETE /:id)
app.post('/:id/products', { preHandler: [verifyJWT] }, InstitutionController.createProduct);
app.put('/:id/products/:productId', { preHandler: [verifyJWT] }, InstitutionController.updateProduct);
app.delete('/:id/products/:productId', { preHandler: [verifyJWT] }, InstitutionController.deleteProduct);
```

- [ ] **Step 3: Verificar compilação**

```powershell
npx.cmd tsc --noEmit
```

---

## Task 5: Backend — atualizar testes de institucions

**Files:**
- Modify: `backend/src/modules/institutions/institution.service.test.ts`
- Modify: `backend/src/modules/institutions/institution.controller.test.ts`

- [ ] **Step 1: Substituir institution.service.test.ts**

```typescript
import { InstitutionService } from './institution.service';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    institution: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    institutionProduct: {
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  },
}));

const mockInstitution = { id: 'i-1', name: 'Nubank', sigla: 'NU', color: '#6366f1', userId: 'user-1', products: [] };

describe('InstitutionService', () => {
  const service = new InstitutionService();

  beforeEach(() => { jest.clearAllMocks(); });

  describe('findAll', () => {
    it('should call findMany with include products scoped to user', async () => {
      (prisma.institution.findMany as jest.Mock).mockResolvedValue([mockInstitution]);
      const result = await service.findAll('user-1');
      expect(prisma.institution.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { name: 'asc' },
        include: { products: { orderBy: { createdAt: 'asc' } } },
      });
      expect(result).toEqual([mockInstitution]);
    });

    it('should return empty array when user has no institutions', async () => {
      (prisma.institution.findMany as jest.Mock).mockResolvedValue([]);
      expect(await service.findAll('user-1')).toEqual([]);
    });
  });

  describe('create', () => {
    it('should create institution without type and return it with products', async () => {
      const created = { ...mockInstitution };
      (prisma.institution.create as jest.Mock).mockResolvedValue(created);
      await service.create({ name: 'Nubank', sigla: 'NU', color: '#6366f1' }, 'user-1');
      expect(prisma.institution.create).toHaveBeenCalledWith({
        data: { name: 'Nubank', sigla: 'NU', color: '#6366f1', userId: 'user-1' },
        include: { products: true },
      });
    });
  });

  describe('update', () => {
    it('should update institution scoped to userId', async () => {
      (prisma.institution.update as jest.Mock).mockResolvedValue(mockInstitution);
      await service.update('i-1', { name: 'Nubank Pro' }, 'user-1');
      expect(prisma.institution.update).toHaveBeenCalledWith({
        where: { id: 'i-1', userId: 'user-1' },
        data: { name: 'Nubank Pro' },
        include: { products: true },
      });
    });
  });

  describe('delete', () => {
    it('should return notFound when institution does not belong to user', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      expect(await service.delete('i-1', 'user-1')).toEqual({ notFound: true });
      expect(prisma.institution.delete).not.toHaveBeenCalled();
    });

    it('should delete and return ok when found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institution.delete as jest.Mock).mockResolvedValue({});
      expect(await service.delete('i-1', 'user-1')).toEqual({ ok: true });
      expect(prisma.institution.delete).toHaveBeenCalledWith({ where: { id: 'i-1' } });
    });
  });

  describe('createProduct', () => {
    it('should return notFound when institution does not belong to user', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      const result = await service.createProduct('i-1', { type: 'bank' }, 'user-1');
      expect(result).toEqual({ notFound: true });
      expect(prisma.institutionProduct.create).not.toHaveBeenCalled();
    });

    it('should create product and return ok with product', async () => {
      const product = { id: 'p-1', institutionId: 'i-1', type: 'bank', nickname: null };
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.create as jest.Mock).mockResolvedValue(product);
      const result = await service.createProduct('i-1', { type: 'bank' }, 'user-1');
      expect(prisma.institutionProduct.create).toHaveBeenCalledWith({
        data: { institutionId: 'i-1', type: 'bank', nickname: null },
      });
      expect(result).toEqual({ ok: true, product });
    });

    it('should pass nickname when provided', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.create as jest.Mock).mockResolvedValue({});
      await service.createProduct('i-1', { type: 'credit_card', nickname: 'Roxo' }, 'user-1');
      expect(prisma.institutionProduct.create).toHaveBeenCalledWith({
        data: { institutionId: 'i-1', type: 'credit_card', nickname: 'Roxo' },
      });
    });
  });

  describe('updateProduct', () => {
    it('should return notFound when institution not found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      expect(await service.updateProduct('i-1', 'p-1', { type: 'broker' }, 'user-1')).toEqual({ notFound: true });
    });

    it('should return notFound when product does not exist (P2025)', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.update as jest.Mock).mockRejectedValue({ code: 'P2025' });
      expect(await service.updateProduct('i-1', 'p-1', { type: 'broker' }, 'user-1')).toEqual({ notFound: true });
    });

    it('should update product and return ok with product', async () => {
      const product = { id: 'p-1', type: 'broker', nickname: null };
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.update as jest.Mock).mockResolvedValue(product);
      const result = await service.updateProduct('i-1', 'p-1', { type: 'broker' }, 'user-1');
      expect(prisma.institutionProduct.update).toHaveBeenCalledWith({
        where: { id: 'p-1', institutionId: 'i-1' },
        data: { type: 'broker' },
      });
      expect(result).toEqual({ ok: true, product });
    });
  });

  describe('deleteProduct', () => {
    it('should return notFound when institution not found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      expect(await service.deleteProduct('i-1', 'p-1', 'user-1')).toEqual({ notFound: true });
    });

    it('should return notFound when product does not exist (P2025)', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.delete as jest.Mock).mockRejectedValue({ code: 'P2025' });
      expect(await service.deleteProduct('i-1', 'p-1', 'user-1')).toEqual({ notFound: true });
    });

    it('should delete product and return ok', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.delete as jest.Mock).mockResolvedValue({});
      expect(await service.deleteProduct('i-1', 'p-1', 'user-1')).toEqual({ ok: true });
      expect(prisma.institutionProduct.delete).toHaveBeenCalledWith({ where: { id: 'p-1', institutionId: 'i-1' } });
    });
  });
});
```

- [ ] **Step 2: Substituir institution.controller.test.ts**

```typescript
import { InstitutionController } from './institution.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    institution: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    institutionProduct: {
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  },
}));

const INST_ID    = '550e8400-e29b-41d4-a716-446655440010';
const PROD_ID    = '550e8400-e29b-41d4-a716-446655440011';
const USER_ID    = 'user-1';

const mockInstitution = { id: INST_ID, name: 'Nubank', sigla: 'NU', color: '#6366f1', userId: USER_ID, products: [] };
const mockProduct     = { id: PROD_ID, institutionId: INST_ID, type: 'bank', nickname: null };

describe('InstitutionController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply   = createMockReply();
  });

  describe('list', () => {
    it('should return all institutions with products', async () => {
      (prisma.institution.findMany as jest.Mock).mockResolvedValue([mockInstitution]);
      await InstitutionController.list(mockRequest, mockReply);
      expect(mockReply.send).toHaveBeenCalledWith([mockInstitution]);
    });
  });

  describe('create', () => {
    it('should create institution without type and return 201', async () => {
      (prisma.institution.create as jest.Mock).mockResolvedValue(mockInstitution);
      mockRequest.body = { name: 'Nubank', sigla: 'NU', color: '#6366f1' };
      await InstitutionController.create(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(mockInstitution);
    });

    it('should return 409 on P2002', async () => {
      (prisma.institution.create as jest.Mock).mockRejectedValue({ code: 'P2002' });
      mockRequest.body = { name: 'Nubank', sigla: 'NU', color: '#6366f1' };
      await InstitutionController.create(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(409);
    });

    it('should rethrow unexpected errors', async () => {
      (prisma.institution.create as jest.Mock).mockRejectedValue(new Error('db failure'));
      mockRequest.body = { name: 'Nubank', sigla: 'NU', color: '#6366f1' };
      await expect(InstitutionController.create(mockRequest, mockReply)).rejects.toThrow('db failure');
    });
  });

  describe('update', () => {
    it('should update and return institution', async () => {
      (prisma.institution.update as jest.Mock).mockResolvedValue({ ...mockInstitution, name: 'XP' });
      mockRequest.params = { id: INST_ID };
      mockRequest.body   = { name: 'XP' };
      await InstitutionController.update(mockRequest, mockReply);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ name: 'XP' }));
    });

    it('should return 404 on P2025', async () => {
      (prisma.institution.update as jest.Mock).mockRejectedValue({ code: 'P2025' });
      mockRequest.params = { id: INST_ID };
      mockRequest.body   = { name: 'X' };
      await InstitutionController.update(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should return 409 on P2002', async () => {
      (prisma.institution.update as jest.Mock).mockRejectedValue({ code: 'P2002' });
      mockRequest.params = { id: INST_ID };
      mockRequest.body   = { name: 'Nubank' };
      await InstitutionController.update(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(409);
    });

    it('should rethrow unexpected errors', async () => {
      (prisma.institution.update as jest.Mock).mockRejectedValue(new Error('unexpected'));
      mockRequest.params = { id: INST_ID };
      mockRequest.body   = { name: 'X' };
      await expect(InstitutionController.update(mockRequest, mockReply)).rejects.toThrow('unexpected');
    });
  });

  describe('delete', () => {
    it('should return 404 when institution not found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: INST_ID };
      await InstitutionController.delete(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should delete and return 204', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institution.delete as jest.Mock).mockResolvedValue({});
      mockRequest.params = { id: INST_ID };
      await InstitutionController.delete(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(204);
    });
  });

  describe('createProduct', () => {
    it('should return 404 when institution not found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: INST_ID };
      mockRequest.body   = { type: 'bank' };
      await InstitutionController.createProduct(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should create product and return 201', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.create as jest.Mock).mockResolvedValue(mockProduct);
      mockRequest.params = { id: INST_ID };
      mockRequest.body   = { type: 'bank' };
      await InstitutionController.createProduct(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(mockProduct);
    });
  });

  describe('updateProduct', () => {
    it('should return 404 when institution not found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: INST_ID, productId: PROD_ID };
      mockRequest.body   = { type: 'broker' };
      await InstitutionController.updateProduct(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should update product and return it', async () => {
      const updated = { ...mockProduct, type: 'broker' };
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.update as jest.Mock).mockResolvedValue(updated);
      mockRequest.params = { id: INST_ID, productId: PROD_ID };
      mockRequest.body   = { type: 'broker' };
      await InstitutionController.updateProduct(mockRequest, mockReply);
      expect(mockReply.send).toHaveBeenCalledWith(updated);
    });
  });

  describe('deleteProduct', () => {
    it('should return 404 when institution not found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: INST_ID, productId: PROD_ID };
      await InstitutionController.deleteProduct(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should delete product and return 204', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.delete as jest.Mock).mockResolvedValue({});
      mockRequest.params = { id: INST_ID, productId: PROD_ID };
      await InstitutionController.deleteProduct(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(204);
    });
  });
});
```

- [ ] **Step 3: Rodar testes do módulo institutions**

```powershell
cd backend; npx.cmd jest src/modules/institutions --no-coverage
```

Esperado: todos os testes passando.

- [ ] **Step 4: Commit**

```powershell
git add src/modules/institutions/
git commit -m "feat(backend): add institution product endpoints and update tests"
```

---

## Task 6: Frontend — atualizar useInstitutions.ts

**Files:**
- Modify: `src/hooks/useInstitutions.ts`

- [ ] **Step 1: Substituir o conteúdo completo do arquivo**

```typescript
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

export type InstitutionType = 'bank' | 'broker' | 'credit_card' | 'insurance' | 'other';

export const INSTITUTION_TYPE_LABELS: Record<InstitutionType, string> = {
  bank: 'Banco',
  broker: 'Corretora',
  credit_card: 'Cartão de crédito',
  insurance: 'Seguradora',
  other: 'Outro',
};

export interface InstitutionProduct {
  id: string;
  type: InstitutionType;
  nickname?: string | null;
}

export interface Institution {
  id: string;
  name: string;
  sigla: string;
  color: string;
  products: InstitutionProduct[];
}

export function useInstitutions() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['institutions', user?.id],
    queryFn: () => api.get<Institution[]>('/institutions'),
    enabled: !!user,
  });
}

export function useCreateInstitution() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; sigla: string; color: string }) =>
      api.post<Institution>('/institutions', data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institutions'] }),
  });
}

export function useUpdateInstitution() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; name?: string; sigla?: string; color?: string }) =>
      api.put<Institution>(`/institutions/${id}`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institutions'] }),
  });
}

export function useDeleteInstitution() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/institutions/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institutions'] }),
  });
}

export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ institutionId, ...data }: { institutionId: string; type: InstitutionType; nickname?: string }) =>
      api.post<InstitutionProduct>(`/institutions/${institutionId}/products`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institutions'] }),
  });
}

export function useUpdateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ institutionId, productId, ...data }: { institutionId: string; productId: string; type?: InstitutionType; nickname?: string }) =>
      api.put<InstitutionProduct>(`/institutions/${institutionId}/products/${productId}`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institutions'] }),
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ institutionId, productId }: { institutionId: string; productId: string }) =>
      api.delete<void>(`/institutions/${institutionId}/products/${productId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institutions'] }),
  });
}
```

---

## Task 7: Frontend — atualizar CategoryPanel.tsx

**Files:**
- Modify: `src/components/settings/CategoryPanel.tsx`

Duas mudanças cirúrgicas:

- [ ] **Step 1: Adicionar `Pencil` ao import de lucide-react (linha 2)**

```typescript
import { ChevronRight, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
```

- [ ] **Step 2: Adicionar `SelectGroup` e `SelectLabel` ao import de shadcn (linha 6)**

```typescript
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
```

- [ ] **Step 3: Substituir o bloco do select "Categoria pai" (linhas 284–303)**

Substituir de `<div className="space-y-1.5">` (a que contém `<Label>Categoria pai</Label>`) até o `</div>` que fecha o Select:

```tsx
<div className="space-y-1.5">
  <Label>Categoria pai</Label>
  <Select
    value={form.parentId ?? 'none'}
    onValueChange={v => setForm(f => ({ ...f, parentId: v === 'none' ? null : v }))}
  >
    <SelectTrigger>
      <SelectValue placeholder="— Nenhuma (raiz) —" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value="none">— Nenhuma (raiz) —</SelectItem>
      {systemCategories.length > 0 && (
        <SelectGroup>
          <SelectLabel>Sistema</SelectLabel>
          {systemCategories.map(c => (
            <SelectItem key={c.id} value={c.id}>
              {c.icon ? `${c.icon} ` : ''}{c.name}
            </SelectItem>
          ))}
        </SelectGroup>
      )}
      {userRootCategories.length > 0 && (
        <SelectGroup>
          <SelectLabel>Minhas categorias</SelectLabel>
          {userRootCategories
            .filter(c => selection?.type !== 'user' || c.id !== (selection as any).category.id)
            .map(c => (
              <SelectItem key={c.id} value={c.id}>
                {c.icon ? `${c.icon} ` : ''}{c.name}
              </SelectItem>
            ))}
        </SelectGroup>
      )}
    </SelectContent>
  </Select>
</div>
```

- [ ] **Step 4: Substituir o bloco `selection.type === 'system'` no painel direito (linhas 245–265)**

Substituir o bloco inteiro `selection.type === 'system' ? (...)` por:

```tsx
selection.type === 'system' ? (
  <div className="space-y-4">
    <p className="text-sm font-semibold">{(selection as any).category.name}</p>
    <p className="text-xs text-muted-foreground">Categoria do sistema — somente leitura.</p>
    <div className="flex items-center justify-between rounded-lg border border-border p-3">
      <div>
        <p className="text-sm font-medium">Visível nas transações</p>
        <p className="text-xs text-muted-foreground">
          {isHidden((selection as any).category.id)
            ? 'Oculta — não aparece nos filtros e formulários.'
            : 'Visível — aparece nos filtros e formulários.'}
        </p>
      </div>
      <Switch
        checked={!isHidden((selection as any).category.id)}
        onCheckedChange={() => handleToggleVisibility((selection as any).category)}
        disabled={toggleVisibility.isPending}
      />
    </div>

    {/* Subcategorias do usuário */}
    <div className="space-y-2">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
        Subcategorias criadas por você
      </p>
      {(() => {
        const subs = userCategories.filter(c => c.parentId === (selection as any).category.id);
        return subs.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma subcategoria criada.</p>
        ) : (
          <div className="flex flex-col gap-1">
            {subs.map(sub => (
              <div key={sub.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                <span className="text-sm flex items-center gap-1.5">
                  {sub.icon && <span>{sub.icon}</span>}
                  {sub.color && <span className="h-2 w-2 rounded-full flex-shrink-0" style={{ backgroundColor: sub.color }} />}
                  <span>{sub.name}</span>
                </span>
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => selectUser(sub)}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        );
      })()}
      <Button
        variant="outline"
        size="sm"
        className="w-full gap-1"
        onClick={() => {
          setSelection({ type: 'new' });
          setForm({ ...DEFAULT_FORM, parentId: (selection as any).category.id });
        }}
      >
        <Plus className="h-3.5 w-3.5" /> Criar subcategoria
      </Button>
    </div>
  </div>
) : (
```

- [ ] **Step 5: Verificar TypeScript**

```powershell
cd "finwise-hub"; npm.cmd run build 2>&1 | Select-String "error TS"
```

Esperado: sem erros.

---

## Task 8: Frontend — reescrever InstitutionPanel.tsx

**Files:**
- Modify: `src/components/settings/InstitutionPanel.tsx`

- [ ] **Step 1: Substituir o conteúdo completo do arquivo**

```tsx
import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  useInstitutions,
  useCreateInstitution,
  useUpdateInstitution,
  useDeleteInstitution,
  useCreateProduct,
  useUpdateProduct,
  useDeleteProduct,
  INSTITUTION_TYPE_LABELS,
  type Institution,
  type InstitutionProduct,
  type InstitutionType,
} from "@/hooks/useInstitutions";
import { cn } from "@/lib/utils";

const COLOR_PALETTE = [
  '#6366f1', '#f59e0b', '#10b981', '#ef4444',
  '#8b5cf6', '#06b6d4', '#f97316', '#64748b',
];

interface InstFormState { name: string; sigla: string; color: string; }
interface ProdFormState { type: InstitutionType; nickname: string; }

const DEFAULT_INST: InstFormState = { name: '', sigla: '', color: COLOR_PALETTE[0] };
const DEFAULT_PROD: ProdFormState = { type: 'bank', nickname: '' };

type Selection =
  | { kind: 'institution'; institution: Institution }
  | { kind: 'product'; institution: Institution; product: InstitutionProduct }
  | { kind: 'new-institution' }
  | { kind: 'new-product'; institutionId: string }
  | null;

export function InstitutionPanel() {
  const { toast } = useToast();
  const { data: institutions = [], isLoading } = useInstitutions();
  const createInstitution = useCreateInstitution();
  const updateInstitution = useUpdateInstitution();
  const deleteInstitution = useDeleteInstitution();
  const createProduct     = useCreateProduct();
  const updateProduct     = useUpdateProduct();
  const deleteProduct     = useDeleteProduct();

  const [selection, setSelection] = useState<Selection>(null);
  const [instForm, setInstForm]   = useState<InstFormState>(DEFAULT_INST);
  const [prodForm, setProdForm]   = useState<ProdFormState>(DEFAULT_PROD);

  function selectInstitution(inst: Institution) {
    setSelection({ kind: 'institution', institution: inst });
    setInstForm({ name: inst.name, sigla: inst.sigla, color: inst.color });
  }

  function selectProduct(inst: Institution, prod: InstitutionProduct) {
    setSelection({ kind: 'product', institution: inst, product: prod });
    setProdForm({ type: prod.type, nickname: prod.nickname ?? '' });
  }

  function selectNewInstitution() {
    setSelection({ kind: 'new-institution' });
    setInstForm(DEFAULT_INST);
  }

  function selectNewProduct(institutionId: string) {
    setSelection({ kind: 'new-product', institutionId });
    setProdForm(DEFAULT_PROD);
  }

  async function handleSaveInstitution() {
    if (!instForm.name.trim() || !instForm.sigla.trim()) {
      toast({ title: 'Preencha nome e sigla', variant: 'destructive' });
      return;
    }
    try {
      if (selection?.kind === 'new-institution') {
        await createInstitution.mutateAsync(instForm);
        toast({ title: 'Instituição criada!' });
      } else if (selection?.kind === 'institution') {
        await updateInstitution.mutateAsync({ id: selection.institution.id, ...instForm });
        toast({ title: 'Instituição atualizada!' });
      }
      setSelection(null);
    } catch {
      toast({ title: 'Erro ao salvar', variant: 'destructive' });
    }
  }

  async function handleDeleteInstitution(id: string) {
    try {
      await deleteInstitution.mutateAsync(id);
      toast({ title: 'Instituição removida!' });
      setSelection(null);
    } catch {
      toast({ title: 'Erro ao remover', variant: 'destructive' });
    }
  }

  async function handleSaveProduct() {
    try {
      if (selection?.kind === 'new-product') {
        await createProduct.mutateAsync({
          institutionId: selection.institutionId,
          type: prodForm.type,
          nickname: prodForm.nickname || undefined,
        });
        toast({ title: 'Produto adicionado!' });
      } else if (selection?.kind === 'product') {
        await updateProduct.mutateAsync({
          institutionId: selection.institution.id,
          productId: selection.product.id,
          type: prodForm.type,
          nickname: prodForm.nickname || undefined,
        });
        toast({ title: 'Produto atualizado!' });
      }
      setSelection(null);
    } catch {
      toast({ title: 'Erro ao salvar produto', variant: 'destructive' });
    }
  }

  async function handleDeleteProduct(institutionId: string, productId: string) {
    try {
      await deleteProduct.mutateAsync({ institutionId, productId });
      toast({ title: 'Produto removido!' });
      setSelection(null);
    } catch {
      toast({ title: 'Erro ao remover produto', variant: 'destructive' });
    }
  }

  const isInstPending = createInstitution.isPending || updateInstitution.isPending;
  const isProdPending = createProduct.isPending || updateProduct.isPending;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4 min-h-[220px]">
      {/* Lista */}
      <div className="border border-border rounded-lg p-3 flex flex-col gap-0.5 overflow-y-auto max-h-[420px]">
        {isLoading ? (
          <p className="text-sm text-muted-foreground p-2">Carregando...</p>
        ) : institutions.length === 0 ? (
          <p className="text-sm text-muted-foreground p-2">Nenhuma instituição cadastrada.</p>
        ) : (
          institutions.map(inst => (
            <div key={inst.id}>
              <button
                onClick={() => selectInstitution(inst)}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-md text-left text-sm transition-colors w-full",
                  selection !== null && 'kind' in selection && selection.kind === 'institution' && selection.institution.id === inst.id
                    ? "bg-primary/10 border border-primary/30"
                    : "hover:bg-muted"
                )}
              >
                <div
                  className="h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
                  style={{ backgroundColor: inst.color }}
                >
                  {inst.sigla}
                </div>
                <span className="font-medium truncate">{inst.name}</span>
              </button>
              {inst.products.map(prod => (
                <button
                  key={prod.id}
                  onClick={() => selectProduct(inst, prod)}
                  className={cn(
                    "flex items-center gap-2 pl-14 pr-3 py-1.5 rounded-md text-left text-xs transition-colors w-full",
                    selection !== null && 'kind' in selection && selection.kind === 'product' && selection.product.id === prod.id
                      ? "bg-primary/10 border border-primary/30 text-foreground"
                      : "text-muted-foreground hover:bg-muted"
                  )}
                >
                  <span className="truncate">
                    {INSTITUTION_TYPE_LABELS[prod.type]}
                    {prod.nickname && <span className="opacity-60"> · {prod.nickname}</span>}
                  </span>
                </button>
              ))}
              <button
                onClick={() => selectNewProduct(inst.id)}
                className="flex items-center gap-1 pl-14 pr-3 py-1 rounded-md text-left text-xs transition-colors w-full text-muted-foreground hover:text-primary hover:bg-muted"
              >
                <Plus className="h-3 w-3" /> Adicionar produto
              </button>
            </div>
          ))
        )}
        <Button variant="outline" size="sm" className="mt-auto w-full gap-1" onClick={selectNewInstitution}>
          <Plus className="h-3.5 w-3.5" /> Nova instituição
        </Button>
      </div>

      {/* Painel direito */}
      <div className="border border-border rounded-lg p-4">
        {!selection ? (
          <div className="flex items-center justify-center h-full min-h-[160px]">
            <p className="text-sm text-muted-foreground text-center">Selecione uma instituição ou crie uma nova.</p>
          </div>
        ) : selection.kind === 'new-institution' || selection.kind === 'institution' ? (
          <div className="space-y-4">
            <p className="text-sm font-semibold">
              {selection.kind === 'new-institution' ? 'Nova instituição' : 'Editar instituição'}
            </p>

            <div className="space-y-1.5">
              <Label htmlFor="inst-name">Nome</Label>
              <Input id="inst-name" value={instForm.name} onChange={e => setInstForm(f => ({ ...f, name: e.target.value }))} placeholder="Ex: Nubank" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="inst-sigla">Sigla (máx 3)</Label>
                <Input
                  id="inst-sigla"
                  value={instForm.sigla}
                  onChange={e => setInstForm(f => ({ ...f, sigla: e.target.value.slice(0, 3).toUpperCase() }))}
                  placeholder="Ex: NU"
                  className="text-center font-bold text-lg"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Cor</Label>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {COLOR_PALETTE.map(c => (
                    <button key={c} type="button" onClick={() => setInstForm(f => ({ ...f, color: c }))}
                      className={cn("h-6 w-6 rounded-full transition-transform", instForm.color === c && "ring-2 ring-offset-1 ring-foreground scale-110")}
                      style={{ backgroundColor: c }} />
                  ))}
                </div>
              </div>
            </div>

            {(instForm.sigla || instForm.name) && (
              <div className="flex items-center gap-2">
                <div className="h-9 w-9 rounded-full flex items-center justify-center text-sm font-bold text-white" style={{ backgroundColor: instForm.color }}>
                  {instForm.sigla || instForm.name.slice(0, 2).toUpperCase()}
                </div>
                <span className="text-sm text-muted-foreground">Prévia do avatar</span>
              </div>
            )}

            {selection.kind === 'institution' && (
              <div className="space-y-2 pt-1 border-t border-border">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider pt-3">Produtos</p>
                {selection.institution.products.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhum produto cadastrado.</p>
                ) : (
                  selection.institution.products.map(prod => (
                    <div key={prod.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                      <span className="text-sm">
                        {INSTITUTION_TYPE_LABELS[prod.type]}
                        {prod.nickname && <span className="text-muted-foreground text-xs"> · {prod.nickname}</span>}
                      </span>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => selectProduct(selection.institution, prod)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive">
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Excluir produto</AlertDialogTitle>
                              <AlertDialogDescription>Deseja remover este produto da instituição?</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction className="bg-destructive hover:bg-destructive/90"
                                onClick={() => handleDeleteProduct(selection.institution.id, prod.id)}>
                                Excluir
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>
                  ))
                )}
                <Button variant="outline" size="sm" className="w-full gap-1" onClick={() => selectNewProduct(selection.institution.id)}>
                  <Plus className="h-3.5 w-3.5" /> Adicionar produto
                </Button>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <Button onClick={handleSaveInstitution} disabled={isInstPending} className="flex-1">
                {isInstPending ? 'Salvando...' : 'Salvar'}
              </Button>
              <Button variant="outline" onClick={() => setSelection(null)}>Cancelar</Button>
              {selection.kind === 'institution' && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="icon" className="text-destructive hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Excluir instituição</AlertDialogTitle>
                      <AlertDialogDescription>Tem certeza? Todos os produtos cadastrados também serão removidos.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction className="bg-destructive hover:bg-destructive/90"
                        onClick={() => handleDeleteInstitution(selection.institution.id)}>
                        Excluir
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm font-semibold">
              {selection.kind === 'new-product' ? 'Novo produto' : 'Editar produto'}
            </p>

            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={prodForm.type} onValueChange={v => setProdForm(f => ({ ...f, type: v as InstitutionType }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.entries(INSTITUTION_TYPE_LABELS) as [InstitutionType, string][]).map(([val, label]) => (
                    <SelectItem key={val} value={val}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prod-nickname">Apelido (opcional)</Label>
              <Input id="prod-nickname" value={prodForm.nickname}
                onChange={e => setProdForm(f => ({ ...f, nickname: e.target.value }))}
                placeholder="Ex: Cartão Roxo, Conta PJ" />
            </div>

            <div className="flex gap-2 pt-1">
              <Button onClick={handleSaveProduct} disabled={isProdPending} className="flex-1">
                {isProdPending ? 'Salvando...' : 'Salvar'}
              </Button>
              <Button variant="outline" onClick={() => setSelection(null)}>Cancelar</Button>
              {selection.kind === 'product' && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="icon" className="text-destructive hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Excluir produto</AlertDialogTitle>
                      <AlertDialogDescription>Deseja remover este produto?</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction className="bg-destructive hover:bg-destructive/90"
                        onClick={() => handleDeleteProduct(selection.institution.id, selection.product.id)}>
                        Excluir
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verificar build**

```powershell
npm.cmd run build 2>&1 | Select-String "error"
```

Esperado: sem erros de TypeScript.

---

## Task 9: Frontend — atualizar testes

**Files:**
- Modify: `src/test/hooks/useInstitutions.test.ts`
- Modify: `src/test/components/settings/PersonalizacaoTab.test.tsx`

- [ ] **Step 1: Substituir useInstitutions.test.ts**

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useInstitutions,
  useCreateInstitution,
  useUpdateInstitution,
  useDeleteInstitution,
  useCreateProduct,
  useUpdateProduct,
  useDeleteProduct,
} from "@/hooks/useInstitutions";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/hooks/useAuth");

const mockUser = { id: "user-1", email: "test@test.com" };
const mockInstitution = { id: "i-1", name: "Nubank", sigla: "NU", color: "#6366f1", products: [] };
const mockProduct     = { id: "p-1", type: "bank", nickname: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
});

describe("useInstitutions", () => {
  it("calls GET /institutions", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    const { result } = renderHook(() => useInstitutions(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/institutions");
  });

  it("is gated on user", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
    renderHook(() => useInstitutions(), { wrapper: createWrapper() });
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });

  it("returns institution list with products", async () => {
    vi.mocked(api.get).mockResolvedValue([mockInstitution]);
    const { result } = renderHook(() => useInstitutions(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([mockInstitution]);
  });
});

describe("useCreateInstitution", () => {
  it("calls POST /institutions without type", async () => {
    vi.mocked(api.post).mockResolvedValue(mockInstitution);
    const { result } = renderHook(() => useCreateInstitution(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Nubank", sigla: "NU", color: "#6366f1" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/institutions", { name: "Nubank", sigla: "NU", color: "#6366f1" });
  });

  it("transitions to error on failure", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Conflict"));
    const { result } = renderHook(() => useCreateInstitution(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Nubank", sigla: "NU", color: "#6366f1" });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useUpdateInstitution", () => {
  it("calls PUT /institutions/:id without type", async () => {
    vi.mocked(api.put).mockResolvedValue(mockInstitution);
    const { result } = renderHook(() => useUpdateInstitution(), { wrapper: createWrapper() });
    result.current.mutate({ id: "i-1", name: "Nubank Pro" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/institutions/i-1", { name: "Nubank Pro" });
  });
});

describe("useDeleteInstitution", () => {
  it("calls DELETE /institutions/:id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { result } = renderHook(() => useDeleteInstitution(), { wrapper: createWrapper() });
    result.current.mutate("i-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/institutions/i-1");
  });
});

describe("useCreateProduct", () => {
  it("calls POST /institutions/:id/products", async () => {
    vi.mocked(api.post).mockResolvedValue(mockProduct);
    const { result } = renderHook(() => useCreateProduct(), { wrapper: createWrapper() });
    result.current.mutate({ institutionId: "i-1", type: "bank" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/institutions/i-1/products", { type: "bank" });
  });

  it("passes nickname when provided", async () => {
    vi.mocked(api.post).mockResolvedValue(mockProduct);
    const { result } = renderHook(() => useCreateProduct(), { wrapper: createWrapper() });
    result.current.mutate({ institutionId: "i-1", type: "credit_card", nickname: "Roxo" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/institutions/i-1/products", { type: "credit_card", nickname: "Roxo" });
  });

  it("transitions to error on failure", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("fail"));
    const { result } = renderHook(() => useCreateProduct(), { wrapper: createWrapper() });
    result.current.mutate({ institutionId: "i-1", type: "bank" });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useUpdateProduct", () => {
  it("calls PUT /institutions/:id/products/:productId", async () => {
    vi.mocked(api.put).mockResolvedValue(mockProduct);
    const { result } = renderHook(() => useUpdateProduct(), { wrapper: createWrapper() });
    result.current.mutate({ institutionId: "i-1", productId: "p-1", type: "broker" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/institutions/i-1/products/p-1", { type: "broker" });
  });
});

describe("useDeleteProduct", () => {
  it("calls DELETE /institutions/:id/products/:productId", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { result } = renderHook(() => useDeleteProduct(), { wrapper: createWrapper() });
    result.current.mutate({ institutionId: "i-1", productId: "p-1" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/institutions/i-1/products/p-1");
  });
});
```

- [ ] **Step 2: Atualizar mocks de useInstitutions em PersonalizacaoTab.test.tsx**

Localizar o bloco `vi.mock("@/hooks/useInstitutions", ...)` e substituir por:

```typescript
vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: vi.fn(),
  useCreateInstitution: vi.fn(),
  useUpdateInstitution: vi.fn(),
  useDeleteInstitution: vi.fn(),
  useCreateProduct: vi.fn(),
  useUpdateProduct: vi.fn(),
  useDeleteProduct: vi.fn(),
  INSTITUTION_TYPE_LABELS: {
    bank: "Banco",
    broker: "Corretora",
    credit_card: "Cartão de crédito",
    insurance: "Seguradora",
    other: "Outro",
  },
}));
```

Localizar o bloco de imports de `useInstitutions` no arquivo e adicionar os novos hooks:

```typescript
import {
  useInstitutions,
  useCreateInstitution,
  useUpdateInstitution,
  useDeleteInstitution,
  useCreateProduct,
  useUpdateProduct,
  useDeleteProduct,
} from "@/hooks/useInstitutions";
```

No `beforeEach`, adicionar mocks para os novos hooks:

```typescript
vi.mocked(useCreateProduct).mockReturnValue(m());
vi.mocked(useUpdateProduct).mockReturnValue(m());
vi.mocked(useDeleteProduct).mockReturnValue(m());
```

Atualizar o mock da instituição nos testes que usam `useInstitutions.mockReturnValue`:

```typescript
// De (com type):
const mockInstitution = { id: "i-1", name: "Nubank", type: "bank" as const, sigla: "NU", color: "#6366f1" };

// Para (com products):
const mockInstitution = { id: "i-1", name: "Nubank", sigla: "NU", color: "#6366f1", products: [] };
```

- [ ] **Step 3: Rodar testes do frontend**

```powershell
cd "finwise-hub"; npm.cmd run test
```

Esperado: todos os testes passando.

- [ ] **Step 4: Verificar cobertura**

```powershell
npm.cmd run test:covarage 2>&1 | Select-String "All files|statements|lines"
```

Esperado: statements ≥ 90%, lines ≥ 90%.

- [ ] **Step 5: Commit final**

```powershell
git add src/hooks/useInstitutions.ts src/components/settings/ src/test/
git commit -m "feat: subcategorias de sistema e produtos de instituição"
```

---

## Self-review

**Spec coverage:**
- ✅ Select "Categoria pai" inclui sistema → Task 7 Step 3
- ✅ Painel direito ao selecionar sistema exibe subcategorias + botão criar → Task 7 Step 4
- ✅ InstitutionProduct model + migração → Task 1
- ✅ Endpoints de produto → Tasks 2-4
- ✅ Lista agrupada empresa/produtos → Task 8
- ✅ Painel empresa com lista de produtos → Task 8
- ✅ Painel produto com formulário tipo+apelido → Task 8
- ✅ Cobertura ≥ 90% → Task 9 Step 4

**Tipos consistentes:**
- `Selection.kind` usado em Tasks 6, 8, 9 — consistente
- `InstitutionProduct` definido em Task 6, usado em Tasks 8, 9 — consistente
- `productParamsSchema` definido em Task 2, usado em Task 4 — consistente
- `prisma.institutionProduct` usado em Tasks 3, 5 — consistente com model Prisma `InstitutionProduct`
