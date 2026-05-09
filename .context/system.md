# System Rules — FinWise Hub

Regras e convenções de código identificadas no projeto. Use como referência ao criar ou modificar qualquer arquivo.

> [!IMPORTANT]
> A fonte primária de verdade para decisões arquiteturais, infraestrutura e segurança é o [adr.md](.context/adr.md).

---

## Stack Técnica

| Camada | Tecnologia |
|---|---|
| Runtime | Vite 8 + React 18 + TypeScript 5 |
| Estilização | Tailwind CSS 3 + shadcn/ui (Radix primitives) |
| Roteamento | React Router v6 |
| Estado assíncrono | TanStack Query v5 (React Query) |
| Banco de dados | Supabase (PostgreSQL via `@supabase/supabase-js`) |
| Formulários | React Hook Form + Zod |
| Gráficos | Recharts |
| Package manager | npm (lock: `package-lock.json`) |
| Containerização | Docker (multi-stage) + Nginx (SPA routing) |
| CI/CD | GitHub Actions |

---

## Convenções de Arquivo e Pasta

```
src/
  pages/          # Um componente por rota — arquivo único, sem subpastas
  components/     # Componentes compartilhados; UI primitives ficam em components/ui/
  hooks/          # Custom hooks; um arquivo por domínio (useTransactions.ts, etc.)
  integrations/   # Clientes de serviços externos — hoje só supabase/
  lib/            # Utilitários puros e dados mock
  App.tsx         # Definição de rotas e providers globais
  main.tsx        # Entry point — mínimo possível
supabase/
  migrations/     # Migrations SQL numeradas (timestamp_descrição.sql)
```

- **Extensões:** `.tsx` para arquivos com JSX; `.ts` para lógica pura.
- **Exports:** componentes de página usam `export default`; hooks e utilities usam named exports.
- **Alias de path:** `@/` aponta para `src/` (configurado no tsconfig e vite.config.ts).

---

## Padrão de Hooks de Dados

Todo acesso ao Supabase segue o padrão abaixo — **nunca chamar `supabase` diretamente dentro de pages**:

```ts
// hooks/useXxx.ts
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { Tables, TablesInsert } from "@/integrations/supabase/types";

export function useXxx() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["xxx", user?.id],
    queryFn: async () => { /* ... */ },
    enabled: !!user,   // ← obrigatório: só busca quando autenticado
  });
}
```

**Regras de cache/invalidação:**
- Mutations sempre invalidam as queries relacionadas via `queryClient.invalidateQueries`.
- Dashboard depende de `transactions` → mutations de transação devem invalidar `["dashboard"]` também.

---

## Autenticação

- `useAuth()` expõe: `user`, `session`, `loading`, `signIn`, `signUp`, `signOut`.
- `ProtectedRoute` em `App.tsx` redireciona para `/auth` quando `!user`.
- O token JWT da sessão Supabase é passado como `Authorization: Bearer <token>` para o backend externo.

---

## Backend Externo (Fastify)

- URL configurada em `VITE_BACKEND_URL` (default: `http://localhost:3333`).
- Endpoints consumidos pelo frontend:
  - `POST /invoices/parse` — upload de fatura (multipart)
  - `GET  /analytics/financial-rule`
  - `GET  /analytics/subscriptions`
  - `GET  /analytics/budget-variance`
  - `GET  /analytics/ai-insights`
  - `POST /analytics/ai-insights/generate`
- Todas as chamadas passam o token JWT no header `Authorization`.

---

## Tipos e Schema

- Os tipos do banco são gerados automaticamente em `src/integrations/supabase/types.ts`.
- **Não criar interfaces manuais para entidades do banco** — usar `Tables<"nome_tabela">`, `TablesInsert<>`, `TablesUpdate<>`.
- Enums do banco exportados via `Constants.public.Enums`.

### Enums ativos

| Enum | Valores |
|---|---|
| `transaction_status` | `confirmed`, `pending`, `review` |
| `transaction_type` | `income`, `expense` |
| `investment_type` | `fixed_income`, `variable_income`, `funds`, `savings`, `crypto`, `others` |
| `investment_status` | `active`, `redeemed`, `matured` |
| `rate_type` | `prefixado`, `posfixado`, `hibrido` |
| `financing_type` | `real_estate`, `vehicle`, `personal`, `education`, `other` |
| `financing_status` | `active`, `paid_off`, `cancelled` |
| `insight_type` | `saving`, `alert`, `general` |

---

## Qualidade e Tipagem

- **Strict Mode:** Todo o projeto deve rodar com `strict: true` no `tsconfig.json`.
- **No Implicit Any:** Proibido o uso de `any` sem justificativa e comentário `// eslint-disable-next-line`.
- **Unused Locals/Parameters:** Variáveis e parâmetros não utilizados causam erro de compilação (preventivo via `tsc`).
- **Null Safety:** Hooks que dependem de sessão devem usar a flag `enabled: !!user` e opcionalmente non-null assertions `user!.id` após garantir que a query só roda se houver usuário.

---

## Internacionalização

- UI e mensagens em **português brasileiro** (pt-BR).
- Formatação de moeda: `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.
- Formatação de data: `toLocaleDateString('pt-BR')` — cuidado com timezone, sempre concatenar `T12:00:00` ao parsear datas ISO sem hora.

---

## Componentes UI

- Components de UI primitivos vêm de `shadcn/ui` (Radix) — ficam em `src/components/ui/`.
- **Não instalar Radix diretamente** — usar o CLI do shadcn ou adicionar via copy-paste no padrão existente.
- Layout global: `AppLayout.tsx` + `AppSidebar.tsx` wrappam todas as páginas autenticadas.
- Toasts: usar `sonner` (componente `<Sonner />`) ou o `use-toast` hook conforme o contexto.
- **Entrada de Datas:** Todo input de data do usuário deve obrigatoriamente utilizar o componente `<DateInput>` (localizado em `src/components/ui/date-input.tsx`).
  - **O quê:** Criação e padronização do componente `DateInput` com máscara `dd/mm/yyyy`.
  - **Porquê:** O input nativo `type="date"` varia de formato visual de acordo com o navegador e idioma do SO. O novo componente garante aderência absoluta ao padrão brasileiro (`dd/mm/yyyy`) em qualquer dispositivo.
  - **Impacto:** Menor risco de confusão na entrada de datas; forms de Transações, Investimentos e Financiamentos foram refatorados para utilizar essa abordagem.
- **Entrada de Valores Financeiros:** Inputs de moeda e taxas devem usar `type="text"` com `inputMode="decimal"`.
  - **O quê:** Substituição de `type="number"` por `type="text" inputMode="decimal"` e tratamento no parse de dados utilizando `.replace(',', '.')`.
  - **Porquê:** O input nativo `type="number"` restringe a entrada da vírgula (',') em alguns navegadores/SO com locale em inglês. A alteração garante que os usuários possam preencher os campos com precisão utilizando o padrão brasileiro de separador decimal.
  - **Impacto:** Melhoria na usabilidade nos formulários das páginas de Transações, Investimentos, Financiamentos e Orçamentos.
- **Gráficos e Visualização de Dados:** Utilizar a biblioteca `recharts` para exibição de dados analíticos.
  - **O quê:** Inclusão de gráficos (ex: PieChart) na página de Investimentos consumindo agregados diretamente do backend via endpoint de summary.
  - **Porquê:** Oferecer uma visão geral rápida da alocação da carteira (por instituição e por tipo de ativo), aliviando processamento no frontend ao repassar a responsabilidade de agregação para o backend Fastify.
  - **Impacto:** Melhoria na experiência do usuário para análise de portfólio; backend precisou ser estendido para retornar agrupamentos adicionais (ex: `byInstitution`).

---

## Migrations

- Arquivo nomeado: `YYYYMMDDHHMMSS_<descrição>.sql`.
- Toda nova tabela deve ter: `id uuid default gen_random_uuid()`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`.
- RLS (Row Level Security) deve ser habilitado em todas as tabelas de usuário — filtrar sempre por `user_id = auth.uid()`.

---

## Testes

- Unitários/integração: **Vitest** + `@testing-library/react` — arquivos em `src/test/`.
- E2E: **Playwright** — config em `playwright.config.ts`, fixture em `playwright-fixture.ts`.
- Script: `npm test` (run único) e `npm run test:watch` (watch mode).

---

## Dados Mock

- `src/lib/mock-data.ts` contém dados de desenvolvimento com interfaces e arrays exportados.
- **Não usar mock-data em produção** — as pages devem consumir os hooks reais.
- O arquivo existe para facilitar desenvolvimento sem backend e para testes unitários.
