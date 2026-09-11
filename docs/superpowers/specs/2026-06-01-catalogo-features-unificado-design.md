# Catálogo de Features Funcionais — Design

Data: 2026-06-01
Serviços afetados: billing-service, admin-service, admin-hub
(finwise-hub: **sem alteração**)

## Problema

Cada plano guarda suas features funcionais como `PlanFeature { featureKey: string (texto livre), limit }`.
O `featureKey` ser texto livre permite erro de escrita, que quebra silenciosamente o gate de acesso
(o backend verifica a key literal). Não há uma lista mestra: cada plano "redigita" as keys.

Objetivo: um **catálogo único de features funcionais** definido uma vez. Cada plano apenas seleciona
quais features do catálogo oferece e define o valor (limite), sem digitar keys.

## Escopo

- **Apenas features funcionais** (as de gate: `transactions_per_month`, `budgets_active`,
  `family_members`, `ai_categorization`, `invoice_parsing`, `advanced_analytics`).
- O checklist de marketing (`Plan.marketingFeatures` JSON `{ text, included }`) **permanece como está,
  sem nenhuma alteração**. O portal do usuário (finwise-hub) não muda.

## Decisões tomadas (brainstorming)

- **Catálogo 100% editável no portal** (CRUD completo, incluindo a `key`).
- **NÃO unificar** com `marketingFeatures` — essa lista de marketing fica separada e inalterada.
- **Permitir excluir qualquer feature** pelo portal, inclusive as que têm gate no código.

## Modelo de dados (billing_db)

### Nova tabela `Feature` (catálogo mestre)

| campo | tipo | observação |
|---|---|---|
| `id` | uuid PK | |
| `key` | string `@unique` | chave do gate, ex.: `transactions_per_month` |
| `label` | string | rótulo amigável p/ o admin, ex.: "Transações por mês" |
| `description` | string? | texto auxiliar opcional |
| `type` | enum `FeatureType` = `BOOLEAN \| LIMIT` | liga/desliga ou cota numérica |
| `unit` | string? | só para LIMIT, ex.: "transações/mês" |
| `sortOrder` | int `@default(0)` | ordem de exibição no admin |
| `createdAt` / `updatedAt` | timestamp | |

### `PlanFeature` refatorada (vínculo plano ↔ feature)

| campo | tipo | observação |
|---|---|---|
| `id` | uuid PK | |
| `planId` | uuid FK → Plan | |
| `featureId` | uuid FK → Feature | **substitui** `featureKey` texto livre |
| `limit` | int? | para LIMIT; null = ilimitado. Para BOOLEAN, fica null |
| | | `@@unique([planId, featureId])` |

- **Presença = habilitada**: o plano só tem linha para as features que oferece (mesma semântica de hoje).
  Não há coluna `included`.
- FK `featureId` com `onDelete: Cascade` — excluir uma feature do catálogo remove os vínculos.
- `Plan.marketingFeatures` (JSON) **permanece inalterado**.

## Compatibilidade com os gates

O código de gate consome um snapshot `{ featureKey, limit }`. O billing continua montando esse
snapshot via join `PlanFeature → Feature.key`. Gates existentes seguem funcionando sem mudança de código.

**Consequência de excluir uma feature com gate:** ela some dos snapshots; o gate vê a feature ausente
e cai no comportamento padrão (negar/limitar). Aceito conscientemente. Features novas criadas no portal
são apenas dados de catálogo até um dev ligar a verificação no backend ("feature fantasma").

## API

### Público `GET /plans` (billing → finwise-hub)
- **Sem mudança de contrato visível ao finwise-hub**: continua retornando `features: [{ featureKey, limit }]`
  (montado via join com o catálogo) e `marketingFeatures` como hoje.

### Interno admin (billing `internal-admin`, exposto via admin-service)
- **Catálogo**: `GET/POST/PUT/DELETE /internal/admin/features` (CRUD do catálogo).
- **Plano**: o endpoint de substituição de features do plano passa a aceitar
  `features: [{ featureId, limit? }]` (substituição atômica, como já é feito hoje, mas por `featureId`).
- Schemas Zod validam `featureId` como uuid de feature existente (sem texto livre).

## Portal admin (admin-hub)

- **Nova página "Catálogo de Features"** (`/features`): tabela com CRUD — key, label, tipo, unidade,
  ordem. Acesso SUPERADMIN.
- **Editor de features do plano** (`/plans/:id/features`): deixa de ter input de texto livre para a key.
  Vira uma **matriz** sobre o catálogo: lista as features do catálogo com um toggle "oferece?" e, para
  as `LIMIT`, um campo de limite (vazio = ilimitado). Salvar envia `[{ featureId, limit }]` das marcadas.
- O dialog de **edição do plano** (Plans.tsx) permanece com o editor de `marketingFeatures` **inalterado**.

## Portal do usuário (finwise-hub)

- **Nenhuma alteração.** Continua consumindo `marketingFeatures` para o checklist e os demais campos
  de apresentação como hoje.

## Migração de dados

Migration Prisma + SQL no billing:
1. Cria enum `FeatureType` e tabela `features`.
2. Semeia o catálogo a partir das 6 keys atuais (`FEATURE_KEYS`):
   - `transactions_per_month` — LIMIT, "Transações por mês", unit "transações/mês"
   - `budgets_active` — LIMIT, "Orçamentos ativos", unit "orçamentos"
   - `family_members` — LIMIT, "Membros da família", unit "membros"
   - `ai_categorization` — BOOLEAN, "Categorização e insights com IA"
   - `invoice_parsing` — BOOLEAN, "Importação de PDF/CSV"
   - `advanced_analytics` — BOOLEAN, "Análises avançadas (50-30-20)"
3. Adiciona `feature_id` em `plan_features`; backfill ligando pela `feature_key` existente; remove a
   coluna `feature_key`.
4. `marketing_features` em `plans` **não é tocada**.
5. O `seed.ts` é ajustado para semear o catálogo e ligar os planos por `featureId` (o bloco de
   `marketingFeatures` no seed permanece inalterado).

## Fora de escopo

- Qualquer mudança em `marketingFeatures` ou no portal do usuário.
- Ligar gates no backend para features novas criadas via portal (continua trabalho de dev).
- Internacionalização dos labels; reordenação drag-and-drop (usa `sortOrder` numérico).

## Critérios de aceite

1. Criar/editar/excluir feature no catálogo via portal funciona.
2. No editor de features do plano não há mais texto livre para key — só seleção do catálogo + limite.
3. Salvar features de um plano persiste por `featureId` e o `/plans` continua retornando
   `{ featureKey, limit }` corretamente (via join).
4. Gates existentes (transações, orçamentos, IA, etc.) continuam funcionando após a migração.
5. `marketingFeatures` e o portal do usuário permanecem exatamente como antes.
