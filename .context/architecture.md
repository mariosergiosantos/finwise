# Architecture — FinWise Hub

Visão geral de como os módulos se conectam e trafegam dados.

---

## Diagrama de Camadas

```
┌─────────────────────────────────────────────────────────────┐
│                         BROWSER                             │
│                                                             │
│  ┌───────────┐   ┌──────────────────────────────────────┐  │
│  │  /auth    │   │  ProtectedRoute (autenticado)         │  │
│  │  Auth.tsx │   │                                       │  │
│  └───────────┘   │  AppLayout (sidebar + outlet)        │  │
│                  │  ┌────────────┬──────────────────┐   │  │
│                  │  │ AppSidebar │    <Page />       │   │  │
│                  │  └────────────┴──────────────────┘   │  │
│                  └──────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
         │                          │
         ▼                          ▼
┌─────────────────┐      ┌──────────────────────┐
│  Supabase Auth  │      │  TanStack Query Cache │
│  (session/JWT)  │      │  (por queryKey)       │
└────────┬────────┘      └──────────┬───────────┘
         │                          │
         ▼                          ▼
┌─────────────────┐      ┌──────────────────────┐
│ supabase client │      │   Custom Hooks        │
│ (integrations/) │      │   (src/hooks/)        │
└────────┬────────┘      └──────────┬───────────┘
         │                          │
         ▼                          ▼
┌─────────────────┐      ┌──────────────────────┐
│  Supabase DB    │      │  Backend Fastify      │
│  (PostgreSQL)   │      │  :3333                │
│  6 tabelas      │      │  (analytics/invoices) │
└─────────────────┘      └──────────────────────┘
```

---

## Roteamento

Definido em `src/App.tsx`:

| Path | Página | Protegida |
|---|---|---|
| `/auth` | `Auth.tsx` | ❌ |
| `/` | `Dashboard.tsx` | ✅ |
| `/transactions` | `Transactions.tsx` | ✅ |
| `/import` | `ImportInbox.tsx` | ✅ |
| `/analysis` | `Analysis.tsx` | ✅ |
| `/budgets` | `Budgets.tsx` | ✅ |
| `/investments` | `Investments.tsx` | ✅ |
| `/financings` | `Financings.tsx` | ✅ |
| `*` | `NotFound.tsx` | ❌ |

---

## Providers Globais (ordem de wrap em App.tsx)

```
QueryClientProvider          ← cache TanStack Query
  AuthProvider               ← contexto de sessão Supabase
    TooltipProvider          ← Radix tooltip global
      <Toaster />            ← shadcn toast
      <Sonner />             ← sonner toast
      BrowserRouter
        Routes               ← definição de rotas
```

---

## Módulos / Domínios

### 1. Autenticação
- **Hook:** `useAuth` — wrappa `supabase.auth.*`, expõe `user`, `session`, `loading`.
- **Fluxo:** `supabase.auth.getSession()` no mount + `onAuthStateChange` para reactive updates.
- **Guard:** `ProtectedRoute` em `App.tsx` verifica `user`, redireciona para `/auth` se nulo.

### 2. Transações
- **Hook:** `useTransactions` / `useCreateTransaction` / `useUpdateTransaction` / `useDeleteTransaction` / `useBulkCreateTransactions`.
- **Tabela:** `transactions` (Supabase).
- **Invalidação:** mutations disparam `["transactions"]` + `["dashboard"]`.
- **Sub-módulo Import:** `useImportedFiles` / `useCreateImportedFile` — tabela `imported_files`.

### 3. Dashboard
- **Hook:** `useDashboardData` — consulta `transactions` direto no Supabase (sem backend), calcula `income`, `expenses`, `balance` e `cashFlow` (6 meses retroativos).
- Não tem tabela própria — é derivado de `transactions`.

### 4. Orçamentos (Budgets)
- **Hook:** `useBudgets` + mutations de create/update/delete.
- **Tabela:** `budgets` (campos: `category`, `monthly_limit`, `month`, `year`, `user_id`).

### 5. Análise / BI
- **Hook:** `useAnalytics.ts` — chama **backend Fastify** (não Supabase diretamente).
- Endpoints: `financial-rule` (regra 50-30-20), `subscriptions` (SaaS Hunter), `budget-variance`, `ai-insights`.
- Usa `supabase.auth.getSession()` para pegar o JWT e passá-lo ao backend.

### 6. Importação de Faturas
- **Hook:** `useInvoiceUpload` — `POST /invoices/parse` no backend Fastify com `multipart/form-data`.
- Retorna lista de `ParsedTransaction[]` para revisão na UI antes de confirmar (`useBulkCreateTransactions`).

### 7. Investimentos
- **Hook:** `useInvestments` — CRUD direto no Supabase.
- **Tabela:** `investments` (enums: `investment_type`, `investment_status`, `rate_type`).

### 8. Financiamentos
- **Hook:** `useFinancings` — CRUD direto no Supabase.
- **Tabela:** `financings` (enums: `financing_type`, `financing_status`).

### 9. Perfis
- **Tabela:** `profiles` (`user_id`, `display_name`, `avatar_url`).
- Não há hook dedicado ainda — sem tela de Settings funcional.

---

## Banco de Dados — Tabelas

```
transactions        ← core do sistema
imported_files      ← controle de faturas importadas
budgets             ← limites por categoria/mês
investments         ← carteira de investimentos
financings          ← financiamentos/dívidas
profiles            ← dados de perfil do usuário
```

As migrations estão em `supabase/migrations/` e seguem ordem cronológica.

---

## Backend Fastify (externo ao repositório)

O frontend consome um backend separado via HTTP. Ele é responsável por:

1. **Parsing de faturas** — recebe PDF/CSV, usa IA (Gemini/Ollama) para categorizar e retorna `ParsedTransaction[]`.
2. **Analytics BI** — consulta o banco (com o JWT do usuário), aplica regras (50-30-20, SaaS Hunter, variância orçamentária).
3. **AI Insights** — gera insights personalizados e persiste na tabela `ai_insights` (gerenciada pelo backend).

Autenticação no backend: valida o JWT via Supabase (`supabase.auth.getUser(token)`).

---

## Fluxo de Dados — Exemplo Completo (Import de Fatura)

```
1. Usuário seleciona PDF em ImportInbox.tsx
2. useInvoiceUpload.upload(file) → POST /invoices/parse (JWT no header)
3. Backend Fastify processa com IA → retorna ParsedTransaction[]
4. UI exibe lista para revisão (categoria, valor, etc.)
5. Usuário confirma → useBulkCreateTransactions.mutate(txs)
6. Supabase INSERT em transactions (com user_id)
7. queryClient.invalidateQueries(["transactions", "dashboard"])
8. Dashboard e Transactions atualizam automaticamente
```

---

## Variáveis de Ambiente (VITE_*)

| Variável | Uso |
|---|---|
| `VITE_SUPABASE_URL` | URL do projeto Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Anon key pública do Supabase |
| `VITE_SUPABASE_PROJECT_ID` | ID do projeto (usado em integrações) |
| `VITE_BACKEND_URL` | URL do backend Fastify (default: `http://localhost:3333`) |
| `VITE_GROQ_API_KEY` | Chave Groq para categorização (pode estar no backend) |

---

## Estratégia de Deploy

### 1. Containerização (Docker)
O Frontend é encapsulado em uma imagem Docker multi-stage:
- **Build Stage:** `node:22-alpine` para compilação (`npm run build`).
- **Final Stage:** `nginx:alpine` para servir arquivos estáticos em `/usr/share/nginx/html`.
- **Nginx Config:** Configurado com `try_files` para suportar roteamento SPA.

### 2. CI/CD (GitHub Actions)
Definido em `.github/workflows/frontend.yml`:
- Trigger: `push` ou `pull_request` no branch `main`.
- Etapas: Linting → Testes Unitários → Verificação de Build.
