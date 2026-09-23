# CLAUDE.md

Orientações para o Claude Code ao trabalhar neste repositório.

Mantenha este arquivo pequeno. Carregue contexto específico da tarefa em `.agents/skills/` apenas quando necessário.

## Visão Geral do Projeto

FinWise Hub é um SPA de finanças pessoais com React 18, TypeScript, Vite, Tailwind, shadcn/Radix, React Router e TanStack Query. Consome os microsserviços REST Fastify via gateway Nginx em `VITE_API_URL` (local: `http://localhost:9000`).

Caminhos principais:

- `src/App.tsx` — providers, declarações de rotas, `ProtectedRoute`.
- `src/lib/api.ts` — a única fronteira HTTP do frontend.
- `src/hooks/` — hooks de domínio (`useAuth`, `useTransactions`, `useBudgets`, etc.).
- `src/pages/` — componentes de página no nível de rota.
- `src/components/ui/` — primitivos shadcn/Radix.

## Comandos

Use `npm.cmd` no PowerShell para evitar problemas de execution-policy.

```powershell
npm.cmd run dev        # Servidor de desenvolvimento Vite em :8080
npm.cmd run build      # Build de produção
npm.cmd run lint       # ESLint
npm.cmd run test       # Vitest uma vez
npm.cmd run test:coverage # Vitest com coverage
npm.cmd run test:watch # Vitest modo watch
```

Para verificações de contexto:

```powershell
.\scripts\agent-health.cmd
```

## BLOQUEIO OBRIGATÓRIO — Antes de qualquer edição de código

**BLOCKING REQUIREMENT:** Nenhum arquivo pode ser editado sem antes executar estas duas etapas, nesta ordem:

1. **Leia o SKILL.md relevante** em `.agents/skills/` (escolha abaixo o de menor escopo).
2. **Execute o checklist** `.agents/checklists/pre-implementation.md`.

Não prossiga sem confirmar ambas as etapas. Isso não é opcional.

## Roteamento de Skills

| Área | SKILL.md a ler |
|---|---|
| `api.ts`, hooks, TanStack Query, query keys, fluxo de auth, mutations | `.agents/skills/react-query-hooks/SKILL.md` |
| Páginas, rotas, layout, convenções de UI, shadcn, Recharts | `.agents/skills/page-development/SKILL.md` |
| Testes Vitest, testes de hooks, smoke tests de páginas | `.agents/skills/testing-workflow/SKILL.md` |
| Auth, tokens, localStorage, uploads, credenciais | `.agents/skills/security-review/SKILL.md` |
| CI, Docker, Nginx, Vite, npm, pipeline de build | `.agents/skills/operations-quality/SKILL.md` |

## Checklists

| Momento | Checklist |
|---|---|
| Antes de qualquer edição de código | `.agents/checklists/pre-implementation.md` ← **OBRIGATÓRIO** |
| Antes de finalizar / commitar | `.agents/checklists/pre-commit.md` |
| Adicionando nova feature ou domínio | `.agents/checklists/feature-review.md` |
| Mudança sensível à segurança | `.agents/checklists/security-review.md` |
| Atualização de contexto de agente | `.agents/checklists/context-governance-review.md` |

## Perfis de Agentes Especialistas

- `.agents/agents/frontend-implementer.md`
- `.agents/agents/test-engineer.md`
- `.agents/agents/security-reviewer.md`
- `.agents/agents/ux-reviewer.md`
- `.agents/agents/architecture-governance-reviewer.md`

## Regras de Arquitetura

- `src/lib/api.ts` é a única fronteira HTTP do frontend; páginas não devem chamar `api.*` diretamente.
- Páginas importam hooks; hooks chamam `api.*`.
- Query keys do React Query incluem `user?.id` para todos os dados autenticados.
- Queries autenticadas usam `enabled: !!user`.
- Mutations invalidam famílias de query key afetadas no sucesso.
- Estado de auth fica em `src/hooks/useAuth.tsx` (React context).
- Chaves de token: `finwise-token` (access), `finwise-refresh-token`.
- Falha no refresh dispara `auth:logout` e limpa o localStorage.
- Sem Redux ou Zustand.
- Novos textos voltados ao usuário em pt-BR.
- Nova funcionalidade só termina com cobertura global mínima de `90%` em `statements` e `lines` no report do Vitest.
- Toda nova funcionalidade deve incluir ou atualizar testes no mesmo fluxo de implementação; não deixe cobertura para um passo posterior.

## Regras de Segurança

- Nunca commite valores reais de `.env`, tokens ou credenciais.
- `VITE_API_URL` é configuração pública, não um secret.
- Autorização de negócio pertence à API do backend.
- Não defina `Content-Type` manualmente para uploads multipart.

## Política de Contexto

A memória primária do projeto fica em `.agents/project/`.

Orientações procedurais pertencem a `.agents/skills/`, revisões repetíveis a `.agents/checklists/`, prompts de especialistas a `.agents/agents/`, e estado duradouro do projeto ou decisões a `.agents/project/`.

Prefira o código-fonte à documentação quando houver conflito.
