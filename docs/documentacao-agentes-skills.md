# Documentação de Agentes e Skills — FinWise Hub

Registro da estrutura de documentação criada para todos os projetos do monorepo.

## Visão Geral

Cada projeto recebeu `CLAUDE.md`, `AGENTS.md` e uma camada de contexto com agentes especializados, skills de workflow e commands/checklists operacionais, seguindo o padrão dos projetos de referência `backend` e `finwise-hub`.

---

## Projetos e Arquivos Criados

| Projeto | CLAUDE.md | AGENTS.md | Agentes | Skills | Commands/Checklists | Total |
|---------|:---------:|:---------:|:-------:|:------:|:-------------------:|------:|
| `auth-service` | ✅ | ✅ | 7 | 7 | 6 | **22** |
| `billing-service` | ✅ | ✅ | 6 | 6 | 5 | **19** |
| `core-finance-service` | ✅ | ✅ | 9 | 9 | 8 | **28** |
| `ai-service` | ✅ | ✅ | 7 | 8 | 6 | **23** |
| `wealth-service` | ✅ | ✅ | 7 | 7 | 6 | **22** |
| `admin-service` | ✅ | ✅ | 6 | 6 | 5 | **19** |
| `admin-hub` | ✅ | ✅ | 5 | 5 | 5 | **17** |
| `AGENTS.md raiz` | — | ✅ atualizado | — | — | — | **1** |
| **Total** | | | | | | **~151** |

---

## Estrutura de Cada Projeto

### Backends (auth-service, billing-service, core-finance-service, wealth-service, admin-service, ai-service)

```
<projeto>/
├── CLAUDE.md                          # Contexto principal para Claude Code
├── AGENTS.md                          # Mesmo conteúdo para Codex e outros agentes
└── .claude/
    ├── agents/                        # Perfis de agentes especializados
    │   ├── service-implementer.md
    │   ├── test-engineer.md
    │   ├── security-reviewer.md
    │   ├── data-prisma-reviewer.md
    │   ├── ops-reviewer.md
    │   ├── architecture-governance-reviewer.md
    │   └── [agentes específicos do projeto]
    ├── skills/                        # Workflows por área de tarefa
    │   ├── service-module.md
    │   ├── prisma-safe-change.md
    │   ├── security-review.md
    │   ├── testing-workflow.md
    │   ├── operations-quality.md
    │   ├── project-governance.md
    │   └── [skills específicas do projeto]
    └── commands/                      # Checklists operacionais
        ├── pre-implementation.md
        ├── pre-commit.md
        ├── api-endpoint-review.md
        ├── operational-change-review.md
        ├── context-governance-review.md
        └── [commands específicos do projeto]
```

### Frontend Admin (admin-hub)

```
admin-hub/
├── CLAUDE.md
├── AGENTS.md
└── .agents/
    ├── agents/                        # Perfis de agentes
    │   ├── frontend-implementer.md
    │   ├── test-engineer.md
    │   ├── security-reviewer.md
    │   ├── ux-reviewer.md
    │   └── architecture-governance-reviewer.md
    ├── skills/                        # Skills organizadas em subdiretórios
    │   ├── react-query-hooks/SKILL.md
    │   ├── page-development/SKILL.md
    │   ├── testing-workflow/SKILL.md
    │   ├── security-review/SKILL.md
    │   └── operations-quality/SKILL.md
    └── checklists/                    # Checklists operacionais
        ├── pre-implementation.md
        ├── pre-commit.md
        ├── feature-review.md
        ├── security-review.md
        └── context-governance-review.md
```

---

## Agentes por Projeto

### auth-service (7 agentes)

| Agente | Responsabilidade |
|--------|-----------------|
| `service-implementer` | Criar ou modificar rotas, controllers, schemas Zod, services |
| `test-engineer` | Escrever, corrigir ou revisar testes Jest e cobertura |
| `security-reviewer` | Auth, JWT, refresh tokens, rate limits, logs, variáveis de ambiente |
| `privacy-reviewer` | Consentimentos LGPD, exportação de dados, exclusão de conta, `deletedAt` |
| `data-prisma-reviewer` | Schema Prisma, migrações, queries, relações, índices |
| `ops-reviewer` | CI/CD, Docker, health checks, métricas, dependências |
| `architecture-governance-reviewer` | CLAUDE.md, AGENTS.md, princípios de arquitetura, decisões |

### billing-service (6 agentes)

| Agente | Responsabilidade |
|--------|-----------------|
| `service-implementer` | Criar ou modificar rotas, controllers, schemas Zod, services |
| `test-engineer` | Escrever, corrigir ou revisar testes Jest e cobertura |
| `security-reviewer` | Auth, JWT (validação), rate limits, logs, variáveis de ambiente |
| `data-prisma-reviewer` | Schema Prisma, migrações, queries, relações, índices |
| `ops-reviewer` | CI/CD, Docker, health checks, métricas, dependências |
| `architecture-governance-reviewer` | CLAUDE.md, AGENTS.md, princípios de arquitetura, decisões |

### core-finance-service (9 agentes)

| Agente | Responsabilidade |
|--------|-----------------|
| `service-implementer` | Criar ou modificar rotas, controllers, schemas Zod, services |
| `test-engineer` | Escrever, corrigir ou revisar testes Jest e cobertura |
| `security-reviewer` | Auth, feature gates, uploads, rate limits, logs |
| `ai-workflow-reviewer` | Prompts de IA, AIAdapter, parsing de JSON, categorização, insights |
| `finance-domain-reviewer` | Cálculos financeiros, analytics, orçamentos, regra 50-30-20 |
| `import-workflow-reviewer` | Upload de arquivos, parsing de faturas, CSV/PDF, importação |
| `data-prisma-reviewer` | Schema Prisma, migrações, queries, relações, índices |
| `ops-reviewer` | CI/CD, Docker, health checks, métricas, dependências |
| `architecture-governance-reviewer` | CLAUDE.md, AGENTS.md, princípios de arquitetura, decisões |

### ai-service (7 agentes)

| Agente | Responsabilidade |
|--------|-----------------|
| `service-implementer` | Criar ou modificar rotas, controllers, schemas Zod, services e workers |
| `test-engineer` | Escrever, corrigir ou revisar testes Jest e cobertura |
| `ai-workflow-reviewer` | Prompts de IA, AIAdapter, parsing de JSON, categorização, insights, workers |
| `security-reviewer` | Service tokens, rate limits, logs, variáveis de ambiente |
| `data-prisma-reviewer` | Schema Prisma, tabelas de cache, migrações, índices |
| `ops-reviewer` | CI/CD, Docker, health checks, métricas, dependências |
| `architecture-governance-reviewer` | CLAUDE.md, AGENTS.md, princípios de arquitetura, decisões |

### wealth-service (7 agentes)

| Agente | Responsabilidade |
|--------|-----------------|
| `service-implementer` | Criar ou modificar rotas, controllers, schemas Zod, services |
| `test-engineer` | Escrever, corrigir ou revisar testes Jest e cobertura |
| `security-reviewer` | Auth, JWT, rate limits, logs, variáveis de ambiente |
| `finance-domain-reviewer` | Cálculos de investimentos, financiamentos, saldo devedor, enums |
| `data-prisma-reviewer` | Schema Prisma, migrações, queries, relações, índices |
| `ops-reviewer` | CI/CD, Docker, health checks, métricas, dependências |
| `architecture-governance-reviewer` | CLAUDE.md, AGENTS.md, princípios de arquitetura, decisões |

### admin-service (6 agentes)

| Agente | Responsabilidade |
|--------|-----------------|
| `service-implementer` | Criar ou modificar rotas, controllers, schemas Zod, services + auditoria |
| `test-engineer` | Escrever, corrigir ou revisar testes Jest e cobertura |
| `security-reviewer` | Auth de admin, ADMIN_JWT_SECRET, roles SUPERADMIN/SUPPORT, auditoria |
| `data-prisma-reviewer` | Schema Prisma (admin_db), migrações, queries, relações, índices |
| `ops-reviewer` | CI/CD, Docker, health checks, métricas, dependências |
| `architecture-governance-reviewer` | CLAUDE.md, AGENTS.md, princípios de arquitetura, decisões |

### admin-hub (5 agentes)

| Agente | Responsabilidade |
|--------|-----------------|
| `frontend-implementer` | Implementar páginas, hooks, componentes UI, fluxos de auth de admin |
| `test-engineer` | Escrever, corrigir ou revisar testes Vitest, hooks, smoke tests |
| `security-reviewer` | Auth de admin, tokens, localStorage, RoleGate, variáveis VITE_ |
| `ux-reviewer` | UI, UX, acessibilidade, responsividade, consistência visual |
| `architecture-governance-reviewer` | CLAUDE.md, AGENTS.md, princípios de arquitetura, decisões |

---

## Skills por Projeto

### Skills comuns a todos os backends

| Skill | Uso |
|-------|-----|
| `service-module` | Criar ou alterar módulos, rotas, controllers, services |
| `prisma-safe-change` | Modificar schema Prisma, criar migrações, otimizar queries |
| `security-review` | Alterar auth, secrets, rate limits, logs |
| `testing-workflow` | Adicionar, corrigir ou revisar testes Jest |
| `operations-quality` | Alterar Dockerfile, docker-compose, scripts npm |
| `project-governance` | Alterar CLAUDE.md, AGENTS.md, decisões de arquitetura |

### Skills específicas

| Projeto | Skill Exclusiva | Uso |
|---------|----------------|-----|
| `auth-service` | `privacy-workflow` | Fluxos LGPD, consentimentos, exportação, `deletedAt` |
| `core-finance-service` | `ai-json-workflow` | Prompts IA, AIAdapter, parsing JSON, cache |
| `core-finance-service` | `financial-domain-rules` | Regra 50-30-20, analytics, orçamentos |
| `core-finance-service` | `file-import-workflow` | Upload PDF/CSV, parsing, importação de transações |
| `ai-service` | `ai-json-workflow` | Prompts IA, AIAdapter, parsing JSON, cache |
| `ai-service` | `redis-streams-worker` | XREADGROUP/XACK, consumer groups, dead letter |
| `wealth-service` | `financial-domain-rules` | Investimentos, financiamentos, enums, saldo devedor |

### Skills do admin-hub (frontend)

| Skill | Uso |
|-------|-----|
| `react-query-hooks` | Hooks de domínio, TanStack Query, fluxo de auth de admin |
| `page-development` | Páginas, rotas, layout, shadcn, Recharts |
| `testing-workflow` | Testes Vitest, hooks, smoke tests de páginas |
| `security-review` | Auth de admin, tokens, RoleGate |
| `operations-quality` | Dockerfile, Nginx, Vite, pipeline de build |

---

## Diferenciações por Projeto

### auth-service
- Agente e skill exclusivos de `privacy-workflow` (LGPD)
- Verificação obrigatória de `deletedAt` em toda leitura de usuário autenticado
- Worker `billing-events.worker` para invalidar cache de planos via Redis Stream
- JWT access (15min) + refresh token com rotação (hash no banco)

### billing-service
- Nota obrigatória: toda mudança de plano deve publicar `billing.plan_updated` via `src/lib/events.ts`
- Sem LGPD (sem `privacy-workflow`)
- Segurança focada em validação de JWT (não emissão)
- Endpoints `internal-admin` para admin-service

### core-finance-service
- Maior conjunto de agentes (9) e skills (9) do ecossistema
- Skills exclusivas: `ai-json-workflow`, `financial-domain-rules`, `file-import-workflow`
- Feature gates verificados via `check-feature.ts` antes de chamadas de IA
- AI: apenas via `aiAdapter.generate` (nunca chamar `gemini.ts` ou `lmstudio.ts` diretamente)
- JSON de IA sempre validado com Zod antes de usar

### ai-service
- Skill exclusiva `redis-streams-worker` com padrão XREADGROUP/XACK
- Workers inicializados junto ao servidor em `server.ts`
- Endpoints públicos (JWT de usuário) e internos (service token) claramente separados
- Cache em camadas: `TransactionCache` → `CompanyIntelligence` → chamada de IA

### wealth-service
- Mais simples do ecossistema (sem Redis, sem IA, sem workers)
- `finance-domain-reviewer` com enums específicos: `InvestmentType`, `InvestmentStatus`, `FinancingType`, `FinancingStatus`
- Patrimônio líquido = soma(investimentos ativos) − soma(financiamentos ativos saldo_devedor)

### admin-service
- Banco de dados `admin_db` e `ADMIN_JWT_SECRET` **separados** dos usuários finais
- Roles: `SUPERADMIN` (acesso total) e `SUPPORT` (acesso restrito)
- `logAdminAction()` obrigatório em toda operação de escrita
- CORS restritivo: apenas `ADMIN_PORTAL_ORIGINS`
- Token de admin: 8h de validade

### admin-hub
- Estrutura `.agents/` (igual ao finwise-hub, não `.claude/`)
- Chaves de token: `admin-token` e `admin-refresh-token` no localStorage
- `RoleGate` para controle de visibilidade de UI por role
- `VITE_ADMIN_API_URL` aponta para admin-service (porta 3004)
- Serve na porta 8081

---

## AGENTS.md Raiz Atualizado

O arquivo `AGENTS.md` na raiz do monorepo foi reescrito para documentar todos os 9 projetos:

- 2 frontends: `finwise-hub` (:8080) e `admin-hub` (:8081)
- 7 backends: `backend` (monolito :3333), `auth-service` (:3001), `billing-service` (:3003), `core-finance-service` (:3002), `wealth-service` (:3005), `admin-service` (:3004), `ai-service`

Inclui: arquitetura do sistema, tabela de comunicação entre serviços, configurações de ambiente por projeto e pontos-chave de integração.
