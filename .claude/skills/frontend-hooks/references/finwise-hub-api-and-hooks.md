# API e Hooks

## Fronteira de Dados Atual

- `src/lib/api.ts` possui as chamadas HTTP do frontend.
- `VITE_API_URL` é a URL base da API do frontend (gateway Nginx, local `http://localhost:9000`); o código não tem fallback, a variável é obrigatória.
- Access token só em memória (`setAccessToken` em `api.ts`); refresh token em cookie HttpOnly (`credentials: 'include'`).
- Fluxo de refresh chama `POST /auth/refresh`; falha no refresh zera o access token e dispara `auth:logout`.

## Padrão de Hook

- Hooks ficam em `src/hooks/`.
- Páginas consomem apenas hooks; não devem chamar `api.get`, `api.post`, `api.put`, `api.delete` ou `api.upload` diretamente.
- Chamadas autenticadas ao React Query incluem `user?.id` na `queryKey` e usam `enabled: !!user`.
- Mutations invalidam todos os domínios afetados. Exemplo: mutations de transação invalidam `["transactions"]` e `["dashboard"]`.

## Domínios

- `useAuth.tsx`: login, registro, logout, restaura usuário atual com `/auth/me`.
- `useTransactions.ts`: lista de transações, resumo, arquivos importados, criação em lote.
- `useBudgets.ts`: orçamentos e gastos por orçamento.
- `useDashboard.ts`: estatísticas do dashboard e fluxo de caixa.
- `useAnalytics.ts`: visão geral de analytics, regra financeira, assinaturas, insights de IA.
- `useInvestments.ts`: lista de investimentos, mutations, resumo.
- `useFinancings.ts`: lista de financiamentos, mutations, pagamento, resumo.
- `useInvoiceUpload.ts`: upload de nota fiscal via arquivo multipart.

## Exceção: useInvoiceUpload

`useInvoiceUpload` não usa TanStack Query. Usa `useState`/`useCallback` diretamente porque upload de nota fiscal é uma operação unidirecional com estado de revisão local em múltiplos passos (upload → processamento → revisão → confirmação), não uma query de servidor cacheável. Este é o único hook em `src/hooks/` que quebra intencionalmente o padrão TanStack Query.

A injeção do token na requisição é tratada por `api.upload()`.

## Orientações de Implementação

- Adicione tipos de resposta/requisição próximos ao hook apenas para mudanças pontuais; crie contratos compartilhados quando múltiplos hooks/páginas precisarem do tipo.
- Evite `catch(() => [])` para erros que a UI deve expor. Mantenha comportamento de fallback apenas onde é uma decisão estabelecida de produto.
- Preserve o comportamento da fila de refresh-token em `api.ts`; bugs de auth afetam todas as páginas protegidas.
