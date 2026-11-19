# AGENTS.md

Orientações para agentes de IA ao trabalhar neste repositório.

Mantenha este arquivo pequeno. Procedimentos, agents e hooks ficam no `.claude/` da raiz do monorepo (veja "Agentes e skills" abaixo).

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

Para verificar o contexto de IA (agents, skills, AGENTS.md), na raiz do monorepo:

```powershell
node scripts/check-agent-context.mjs
```

## Agentes e skills

Agents, skills e hooks ficam no `.claude/` da **raiz do monorepo** (comece a sessão na raiz). Fluxo
completo de uma feature: skill `dev-workflow`. Antes de commitar: skill `pre-commit`.

Skills mais usadas aqui (`.claude/skills/<nome>/SKILL.md`):

- `frontend-hooks`: `api.ts`, hooks de domínio, query keys, mutations, visão familiar.
- `frontend-pages`: páginas, rotas, layout, formulários, gráficos, SEO.
- `frontend-testing`: Vitest, testes de hooks e smoke tests, cobertura de 90%.
- `security-review`: auth, JWT interno Ed25519, gates, rate limit, logs, tokens.
- `ops-quality`: Dockerfile, compose, gateway, CI/CD, env, health check.

Agents úteis: `frontend-implementer`, `test-engineer`, `code-reviewer`, `security-reviewer`, `qa-engineer`.

Estado, decisões e roadmap deste app ficam em `finwise-hub/.claude/project/`.

## Regras de Arquitetura

- `src/lib/api.ts` é a única fronteira HTTP do frontend; páginas não devem chamar `api.*` diretamente.
- Páginas importam hooks; hooks chamam `api.*`.
- Query keys do React Query incluem `user?.id` para todos os dados autenticados.
- Queries autenticadas usam `enabled: !!user`.
- Mutations invalidam famílias de query key afetadas no sucesso.
- Estado de auth fica em `src/hooks/useAuth.tsx` (React context).
- Access token só em memória (`setAccessToken` em `src/lib/api.ts`); refresh token em cookie HttpOnly (`credentials: 'include'`). Nada de token no localStorage (só o booleano `finwise-session-hint`).
- Falha no refresh dispara `auth:logout` e zera o access token.
- Sem Redux ou Zustand.
- Novos textos voltados ao usuário em pt-BR.
- Nova funcionalidade só termina com cobertura global mínima de `90%` em `statements` e `lines` no report do Vitest.
- Toda nova funcionalidade deve incluir ou atualizar testes no mesmo fluxo de implementação; não deixe cobertura para um passo posterior.

## Regras de Segurança

- Nunca commite valores reais de `.env`, tokens ou credenciais.
- `VITE_API_URL` é configuração pública, não um secret.
- Autorização de negócio pertence à API do backend.
- Não defina `Content-Type` manualmente para uploads multipart.
