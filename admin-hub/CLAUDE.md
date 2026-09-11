# CLAUDE.md

Orientacoes para o Claude Code ao trabalhar neste painel administrativo.

Mantenha este arquivo pequeno. Carregue contexto especifico da tarefa em `.agents/skills/` apenas quando necessario.

## Visao Geral do Projeto

Admin Hub e um SPA de administracao com React 19, TypeScript, Vite, Tailwind, shadcn/Radix, React Router e TanStack Query. Consome o admin-service em `VITE_ADMIN_API_URL` (padrao `http://localhost:3004`).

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

## BLOQUEIO OBRIGATORIO - Antes de qualquer edicao de codigo

**BLOCKING REQUIREMENT:** Nenhum arquivo pode ser editado sem antes executar estas duas etapas, nesta ordem:

1. **Leia o SKILL.md relevante** em `.agents/skills/` (escolha abaixo o de menor escopo).
2. **Execute o checklist** `.agents/checklists/pre-implementation.md`.

Nao prossiga sem confirmar ambas as etapas. Isso nao e opcional.

## Roteamento de Skills

| Area | SKILL.md a ler |
|---|---|
| `api.ts`, hooks, TanStack Query, query keys, fluxo de auth de admin | `.agents/skills/react-query-hooks/SKILL.md` |
| Paginas, rotas, layout, convencoes de UI, shadcn, Recharts | `.agents/skills/page-development/SKILL.md` |
| Testes Vitest, testes de hooks, smoke tests de paginas | `.agents/skills/testing-workflow/SKILL.md` |
| Auth de admin, tokens, localStorage, RoleGate | `.agents/skills/security-review/SKILL.md` |
| CI, Docker, Nginx, Vite, npm, pipeline de build | `.agents/skills/operations-quality/SKILL.md` |

## Checklists

| Momento | Checklist |
|---|---|
| Antes de qualquer edicao de codigo | `.agents/checklists/pre-implementation.md` <- **OBRIGATORIO** |
| Antes de finalizar / commitar | `.agents/checklists/pre-commit.md` |
| Adicionando nova feature ou dominio | `.agents/checklists/feature-review.md` |
| Mudanca sensivel a seguranca | `.agents/checklists/security-review.md` |
| Atualizacao de contexto de agente | `.agents/checklists/context-governance-review.md` |

## Perfis de Agentes Especialistas

- `.agents/agents/frontend-implementer.md`
- `.agents/agents/test-engineer.md`
- `.agents/agents/security-reviewer.md`
- `.agents/agents/ux-reviewer.md`
- `.agents/agents/architecture-governance-reviewer.md`

## Regras de Arquitetura

- `src/lib/api.ts` e a unica fronteira HTTP do frontend; paginas nao devem chamar `api.*` diretamente.
- Paginas importam hooks; hooks chamam `api.*`.
- Query keys do React Query incluem `admin?.id` para todos os dados autenticados.
- Queries autenticadas usam `enabled: !!admin`.
- Mutations invalidam familias de query key afetadas no sucesso.
- Estado de auth fica em `src/hooks/useAdminAuth.tsx` (React context).
- Chaves de token: `admin-token` (access), `admin-refresh-token`.
- Falha no refresh dispara `auth:logout` e limpa o localStorage.
- RoleGate controla visibilidade de UI por role (SUPERADMIN vs. SUPPORT).
- Sem Redux ou Zustand.
- Novos textos voltados ao usuario em pt-BR.
- Nova funcionalidade so termina com cobertura global minima de `90%` em `statements` e `lines`.

## Regras de Seguranca

- Nunca commite valores reais de `.env`, tokens ou credenciais.
- `VITE_ADMIN_API_URL` e configuracao publica, nao um secret.
- Autorizacao de negocio pertence ao admin-service.
- RoleGate oculta UI; backend e responsavel pela validacao de role real.

## Politica de Contexto

A memoria primaria do projeto fica em `.agents/project/`.

Orientacoes procedurais pertencem a `.agents/skills/`, revisoes repetiveis a `.agents/checklists/`, prompts de especialistas a `.agents/agents/`, e estado duradouro a `.agents/project/`.

Prefira o codigo-fonte a documentacao quando houver conflito.
