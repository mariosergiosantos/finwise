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
│  Auth Context   │      │  TanStack Query Cache │
│  (JWT no Local) │      │  (por queryKey)       │
└────────┬────────┘      └──────────┬───────────┘
         │                          │
         ▼                          ▼
┌─────────────────┐      ┌──────────────────────┐
│   HTTP Client   │      │   Custom Hooks        │
│  (axios/fetch)  │      │   (src/hooks/)        │
└────────┬────────┘      └──────────┬───────────┘
         │                          │
         ▼                          ▼
┌───────────────────────────────────────────────┐
│              Backend Fastify                  │
│                   :3333                       │
│    (CRUD de todas as tabelas e Analytics)     │
└───────────────────────────────────────────────┘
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
  AuthProvider               ← contexto de sessão JWT local
    TooltipProvider          ← Radix tooltip global
      <Toaster />            ← shadcn toast
      <Sonner />             ← sonner toast
      BrowserRouter
        Routes               ← definição de rotas
```

---

## Módulos / Domínios

### 1. Autenticação
- **Hook:** `useAuth` — encapsula o JWT armazenado no LocalStorage, expõe `user`, `loading`.
- **Fluxo:** Na carga inicial verifica se o JWT existe. Comunica com `/auth/login` e `/auth/register` do backend.
- **Guard:** `ProtectedRoute` em `App.tsx` verifica `user`, redireciona para `/auth` se nulo.

### 2. Transações
- **Hook:** `useTransactions` / `useCreateTransaction` / `useUpdateTransaction` / `useDeleteTransaction` / `useBulkCreateTransactions`.
- **Comunicação:** Todas as chamadas batem nos endpoints `/transactions` do Backend Fastify.
- **Invalidação:** mutations disparam `["transactions"]` + `["dashboard"]`.

### 3. Dashboard
- **Hook:** `useDashboardData` — chama endpoint do backend para buscar totais ou busca `transactions` via backend.

### 4. Orçamentos (Budgets)
- **Hook:** `useBudgets` + mutations de create/update/delete (via `/budgets` no backend).

### 5. Análise / BI
- **Hook:** `useAnalytics.ts` — chama **backend Fastify**.
- Endpoints: `financial-rule` (regra 50-30-20), `subscriptions` (SaaS Hunter), `budget-variance`, `ai-insights`.

### 6. Importação de Faturas
- **Hook:** `useInvoiceUpload` — `POST /invoices/parse` no backend Fastify com `multipart/form-data`.
- Retorna lista de `ParsedTransaction[]` para revisão na UI antes de confirmar (`useBulkCreateTransactions`).

### 7. Investimentos e Financiamentos
- **Hooks:** `useInvestments` / `useFinancings` — chamam `/investments` e `/financings` no backend Fastify.

---

## Banco de Dados — Tabelas (Gerenciadas pelo Backend via Prisma)

```
users               ← autenticação e perfis
transactions        ← core do sistema
imported_files      ← controle de faturas importadas
budgets             ← limites por categoria/mês
investments         ← carteira de investimentos
financings          ← financiamentos/dívidas
```

Não há migrações SQL locais no frontend; o schema é gerenciado pelo `Prisma` no repositório backend.

---

## Backend Fastify (externo ao repositório)

O frontend consome um backend separado via HTTP. Ele é responsável por:

1. **Autenticação (JWT)** — gera tokens, valida sessões e armazena usuários.
2. **Operações CRUD** — acessa e persiste dados no PostgreSQL via Prisma.
3. **Parsing de faturas** — recebe PDF/CSV, usa IA (Gemini/Ollama) para categorizar e retorna `ParsedTransaction[]`.
4. **Analytics BI** — aplica regras (50-30-20, SaaS Hunter, variância orçamentária).
5. **AI Insights** — gera insights personalizados.

---

## Fluxo de Dados — Exemplo Completo (Import de Fatura)

```
1. Usuário seleciona PDF em ImportInbox.tsx
2. useInvoiceUpload.upload(file) → POST /invoices/parse (JWT no header Authorization: Bearer <token>)
3. Backend Fastify processa com IA → retorna ParsedTransaction[]
4. UI exibe lista para revisão (categoria, valor, etc.)
5. Usuário confirma → useBulkCreateTransactions.mutate(txs)
6. Backend POST /transactions salva tudo via Prisma
7. queryClient.invalidateQueries(["transactions", "dashboard"])
8. Dashboard e Transactions atualizam automaticamente
```

---

## Variáveis de Ambiente (VITE_*)

| Variável | Uso |
|---|---|
| `VITE_BACKEND_URL` | URL do backend Fastify (default: `http://localhost:3333`) |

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
