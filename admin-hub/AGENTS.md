# AGENTS.md

Orientações para agentes de IA ao trabalhar neste painel administrativo.

Mantenha este arquivo pequeno. Procedimentos, agents e hooks ficam no `.claude/` da raiz do monorepo (veja "Agentes e skills" abaixo).

## Visao Geral do Projeto

Admin Hub e um SPA de administracao com React 19, TypeScript, Vite, Tailwind, shadcn/Radix, React Router e TanStack Query. Consome o admin-service em `VITE_ADMIN_API_URL` (padrao `http://localhost:4001`).

Caminhos principais:

- `src/App.tsx` - providers, declaracoes de rotas, `ProtectedAdminRoute`.
- `src/lib/api.ts` - a unica fronteira HTTP do frontend.
- `src/hooks/` - hooks de dominio (`useAdminAuth`, `usePlans`, `usePromotions`, etc.).
- `src/pages/` - componentes de pagina no nivel de rota.
- `src/components/ui/` - primitivos shadcn/Radix.
- `src/components/layout/AdminShell.tsx` - layout principal com sidebar.
- `src/components/layout/RoleGate.tsx` - controle de acesso por role.

## Comandos

Use `npm.cmd` no PowerShell para evitar problemas de execution-policy.

```powershell
npm.cmd run dev        # Servidor de desenvolvimento Vite em :8081
npm.cmd run build      # Build de producao
npm.cmd run lint       # ESLint
npm.cmd run test       # Vitest uma vez
npm.cmd run test:coverage # Vitest com coverage
npm.cmd run test:watch # Vitest modo watch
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

## Regras de Arquitetura

- `src/lib/api.ts` e a unica fronteira HTTP do frontend; paginas nao devem chamar `api.*` diretamente.
- Paginas importam hooks; hooks chamam `api.*`.
- Query keys do React Query incluem `admin?.id` para todos os dados autenticados.
- Queries autenticadas usam `enabled: !!admin`.
- Mutations invalidam familias de query key afetadas no sucesso.
- Estado de auth fica em `src/hooks/useAdminAuth.tsx` (React context).
- Access token so em memoria (`setAccessToken` em `src/lib/api.ts`); refresh token em cookie HttpOnly (`credentials: 'include'`). Nada de token no localStorage.
- Falha no refresh dispara `auth:logout` e zera o access token.
- RoleGate controla visibilidade de UI por role (SUPERADMIN vs. SUPPORT).
- Sem Redux ou Zustand.
- Novos textos voltados ao usuario em pt-BR.
- Nova funcionalidade so termina com cobertura global minima de `90%` em `statements` e `lines`.

## Regras de Seguranca

- Nunca commite valores reais de `.env`, tokens ou credenciais.
- `VITE_ADMIN_API_URL` e configuracao publica, nao um secret.
- Autorizacao de negocio pertence ao admin-service.
- RoleGate oculta UI; backend e responsavel pela validacao de role real.
