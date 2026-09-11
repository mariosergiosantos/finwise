# Design: Subcategorias de sistema e Produtos de instituição

**Data:** 2026-05-19
**Contexto:** Iteração sobre a aba Personalização (Settings) entregue em 2026-05-18.

---

## Resumo

Duas melhorias independentes na aba Personalização:

1. **Categorias** — permitir que o usuário crie subcategorias filhas de categorias de sistema; exibir essas subcategorias ao selecionar a categoria pai de sistema.
2. **Instituições** — substituir o campo `type` único por uma lista de produtos por instituição, permitindo que uma mesma empresa (ex: Nubank) tenha conta corrente e cartão de crédito cadastrados.

---

## 1. Subcategorias sob categorias de sistema

### Motivação

Hoje, ao selecionar "Alimentação" (sistema), o painel direito exibe apenas o toggle de visibilidade. O usuário não consegue criar "Restaurantes" ou "Mercado" como subcategorias de "Alimentação". O backend já suporta `parentId` apontando para qualquer categoria — a mudança é somente de UI.

### Mudanças

**Sem alteração de backend.**

#### `CategoryPanel.tsx` — Select "Categoria pai"

O campo "Categoria pai" no formulário de criar/editar categoria hoje lista apenas categorias raiz do usuário. Passa a listar dois grupos:

- **Categorias do sistema** — todas as categorias de sistema disponíveis
- **Minhas categorias pai** — categorias raiz do usuário (sem parentId)

Nenhuma das duas restringe a criação; são apenas grupos visuais no `<select>`.

#### `CategoryPanel.tsx` — Painel direito ao selecionar categoria de sistema

```
[ Toggle: Visível nas transações  ○ ]

Subcategorias criadas por você
  ┌─────────────────────────────────┐
  │ 🎬 Cinema          [editar]     │
  │ 🎮 Games           [editar]     │
  └─────────────────────────────────┘
  [ + Criar subcategoria ]
```

- A lista filtra `allCategories` por `isSystem: false && parentId === systemCategory.id`.
- Clicar em "editar" carrega a subcategoria no formulário de edição (painel direito).
- Clicar em "+ Criar subcategoria" abre o formulário com "Categoria pai" pré-preenchido com o ID da categoria de sistema selecionada.
- Se não houver subcategorias, exibe estado vazio: *"Nenhuma subcategoria criada"*.

---

## 2. Produtos de instituição

### Motivação

O modelo atual `Institution { name, type, sigla, color }` permite apenas um tipo por entrada. Para representar que Nubank tem conta corrente (banco) e cartão de crédito, o usuário precisaria criar dois registros desconectados. A solução é separar **empresa** de **produto**.

### Modelo de dados

#### Antes

```
Institution { id, userId, name, type, sigla, color }
```

#### Depois

```
Institution { id, userId, name, sigla, color, products[] }

InstitutionProduct { id, institutionId, type, nickname?, createdAt, updatedAt }
```

- `Institution.type` é removido.
- `InstitutionProduct.type` — enum: `bank | broker | credit_card | insurance | other`.
- `InstitutionProduct.nickname` — texto livre opcional (ex: "Cartão Roxo", "Conta PJ").
- Sem constraint única em produtos: permite dois produtos do mesmo tipo com apelidos diferentes.
- `onDelete: Cascade` — excluir a empresa exclui todos os produtos.

### Migração de banco

```sql
-- Remove type de institutions
ALTER TABLE institutions DROP COLUMN type;

-- Cria tabela de produtos
CREATE TABLE institution_products (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  type           VARCHAR(20) NOT NULL,
  nickname       VARCHAR(100),
  created_at     TIMESTAMP DEFAULT now(),
  updated_at     TIMESTAMP DEFAULT now()
);
```

### Backend — novos endpoints

```
POST   /institutions/:id/products              ← { type, nickname? }       → 201
PUT    /institutions/:id/products/:productId   ← { type?, nickname? }      → 200
DELETE /institutions/:id/products/:productId                               → 204
```

`GET /institutions` retorna instituições com `products[]` incluídos (eager load).

#### Validação (`institution.schema.ts`)

```typescript
export const createProductSchema = z.object({
  type: z.enum(['bank', 'broker', 'credit_card', 'insurance', 'other']),
  nickname: z.string().max(100).optional(),
});
export const updateProductSchema = createProductSchema.partial();
```

#### Serviço (`institution.service.ts`) — novos métodos

```typescript
createProduct(institutionId, data, userId)   // verifica ownership da empresa
updateProduct(institutionId, productId, data, userId)
deleteProduct(institutionId, productId, userId)
```

`findAll` passa a fazer `include: { products: true }`.

### Frontend

#### `useInstitutions.ts`

```typescript
export interface InstitutionProduct {
  id: string
  type: InstitutionType
  nickname?: string | null
}

export interface Institution {
  id: string
  name: string
  sigla: string
  color: string
  products: InstitutionProduct[]
}

// Novos hooks
export function useCreateProduct()  // POST /institutions/:id/products
export function useUpdateProduct()  // PUT /institutions/:id/products/:productId
export function useDeleteProduct()  // DELETE /institutions/:id/products/:productId
```

Invalidação: todas as mutations invalidam `["institutions"]`.

#### `InstitutionPanel.tsx`

**Painel esquerdo — lista agrupada:**

```
● Nubank  [NU]
    Banco  ·  Conta Corrente
    Cartão de crédito  ·  Cartão Roxo
● XP Investimentos  [XP]
    Corretora
    Cartão de crédito
[ + Nova instituição ]
```

Cada item de empresa é clicável (carrega formulário de edição da empresa). Cada produto é clicável (carrega formulário de edição do produto).

**Painel direito — empresa selecionada:**

- Formulário: nome, sigla, cor.
- Lista de produtos da empresa com botão de editar e excluir (AlertDialog).
- Botão "+ Adicionar produto".
- Botão "Excluir empresa" (AlertDialog — avisa que todos os produtos serão removidos).

**Painel direito — produto selecionado:**

- Formulário: tipo (select), apelido (input opcional).
- Botão "Salvar" e "Excluir produto" (AlertDialog).

**Estado de seleção (discriminated union):**

```typescript
type Selection =
  | { kind: 'institution'; institution: Institution }
  | { kind: 'product'; institution: Institution; product: InstitutionProduct }
  | { kind: 'new-institution' }
  | { kind: 'new-product'; institutionId: string }
  | null
```

---

## Sequência de implementação

### Fase 1 — Backend
1. Atualizar Prisma schema: remover `type` de `Institution`, criar model `InstitutionProduct`
2. Criar migração SQL
3. Atualizar `institution.schema.ts`: remover `type` de create/update, adicionar `createProductSchema` e `updateProductSchema`
4. Atualizar `institution.service.ts`: `findAll` com include, + `createProduct`, `updateProduct`, `deleteProduct`
5. Atualizar `institution.controller.ts`: + handlers `createProduct`, `updateProduct`, `deleteProduct`
6. Atualizar `institution.routes.ts`: registrar novas rotas
7. Atualizar testes do backend

### Fase 2 — Frontend hooks
8. Atualizar `useInstitutions.ts`: nova interface, novos hooks de produto

### Fase 3 — Frontend componentes
9. Atualizar `CategoryPanel.tsx`: select de pai com categorias de sistema + subcategorias listadas
10. Atualizar `InstitutionPanel.tsx`: modelo de empresa + produtos

### Fase 4 — Testes frontend
11. Atualizar `useInstitutions.test.ts`
12. Atualizar `PersonalizacaoTab.test.tsx`
13. Verificar cobertura ≥ 90%

---

## Critérios de aceitação

- [ ] Ao criar categoria, o select "Categoria pai" lista categorias de sistema e categorias raiz do usuário.
- [ ] Ao selecionar categoria de sistema, o painel direito exibe toggle de visibilidade + lista de subcategorias do usuário + botão "+ Criar subcategoria".
- [ ] "+ Criar subcategoria" abre formulário com a categoria de sistema pré-selecionada como pai.
- [ ] Clicar em "editar" numa subcategoria listada carrega o formulário de edição.
- [ ] Instituição pode ser criada sem tipo (apenas nome, sigla, cor).
- [ ] Produtos são adicionados à instituição com tipo e apelido opcional.
- [ ] Lista de instituições exibe empresa com produtos aninhados abaixo.
- [ ] Excluir empresa com AlertDialog remove empresa e todos os produtos.
- [ ] Cobertura global backend e frontend ≥ 90%.
