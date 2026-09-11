# Princípios de Arquitetura

Use como referência concisa de arquitetura. Prefira o código-fonte quando este arquivo e a implementação divergirem.

## Decisões Principais

- Runtime: SPA no browser; build via Vite, servido via Nginx.
- Framework: React 18 com TypeScript no modo strict.
- Estado: TanStack Query v5 para estado de servidor; sem Redux ou Zustand; `AuthContext` apenas para auth.
- UI: primitivos headless shadcn/Radix em `src/components/ui/`; Tailwind para estilização.
- Roteamento: React Router v6; rotas declaradas em `src/App.tsx`.
- Validação: Zod para input de formulários quando necessário; React Hook Form para estado de formulários.
- HTTP: fronteira única em `src/lib/api.ts`; backend REST JSON em `VITE_API_URL`.
- Auth: tokens JWT no localStorage (`finwise-token`, `finwise-refresh-token`); backend possui toda autorização.
- Idioma: pt-BR para todos os textos voltados ao usuário.

## Fronteira do Fluxo de Dados

```
Pages → Hooks → api.ts → Backend REST API
```

Páginas não devem chamar `api.*` diretamente. Hooks não devem ser chamados de outros hooks fora do `useAuth`.

## Convenção de Query Keys

Todas as queries autenticadas:
- incluem `user?.id` como segundo segmento da chave para isolamento de dados.
- usam `enabled: !!user` para evitar fetches não autenticados.
- invalidam famílias de query relacionadas no sucesso de mutation.

## Fronteira de Módulo

- `src/lib/api.ts` — HTTP, injeção de token, fila de retry 401, fluxo de refresh.
- `src/hooks/` — acesso a dados de domínio e mutations via TanStack Query.
- `src/pages/` — orquestração de rotas e renderização apenas.
- `src/components/ui/` — primitivos; não faça fork do shadcn a menos que estritamente necessário.
- `src/lib/utils.ts` — apenas `cn()`.
- `src/lib/mock-data.ts` — `formatCurrency()`, `formatDate()`, árvore de `categories` hardcoded e dados de fixture estáticos. Code smell conhecido: utilitários estão co-localizados com fixtures de desenvolvimento e devem eventualmente ser migrados para `utils.ts`.

## Regras Operacionais

- Não adicione lógica de autorização no lado do cliente; delegue às respostas da API do backend.
- Não defina `Content-Type` para uploads multipart; deixe o browser gerenciar.
- Não use `console.log` para depuração em código de produção.
- Mantenha o tratamento de tokens isolado em `api.ts` e `useAuth.tsx`.

## Regra de Desvio

Se uma mudança quebra intencionalmente esses princípios, documente o motivo em `.agents/project/decisions.md` antes de implementar mudanças estruturais amplas.
