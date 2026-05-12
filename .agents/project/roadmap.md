# Roadmap

Gaps conhecidos e trabalhos futuros. Não é uma lista de compromissos.

## Curto Prazo (Dívida de Qualidade)

- Corrigir dívida de `no-explicit-any` do ESLint em hooks e componentes (incluindo parâmetros de credenciais de `useAuth.tsx`).
- Corrigir ~10 testes Vitest falhando (drift de testes, não bugs de produto — veja `current-state.md`).
- Adicionar cobertura E2E com Playwright para os fluxos críticos de auth e transações.
- Implementar estados de skeleton de carregamento consistentes entre páginas.
- Centralizar tratamento de erros (error boundary ou padrão compartilhado de exibição de erros).
- Remover `console.error` de `ImportInbox.tsx`; expor erros através do estado de toast/erro existente.
- Migrar `formatCurrency()` e `formatDate()` de `src/lib/mock-data.ts` para `src/lib/utils.ts`.
- Padronizar em um único sistema de toast: migrar páginas que usam `useToast` (shadcn) para `sonner`.
- Adicionar hook `useCategories` que busca do `GET /categories` do backend e substituir a lista hardcoded de `categories` em `mock-data.ts` usada pelo `ImportInbox`.

## Gaps de Produto

- Página de configurações/perfil: rota, componente de página, hook e contrato de backend necessários.
- Edição de perfil com upload de avatar.
- Toggle de modo escuro na UI (next-themes está instalado; conexão ao controle de UI pendente).

## Features Futuras

- Metas de poupança com rastreamento de progresso.
- Alertas de orçamento e notificações push.
- Exportação de relatórios (PDF, Excel/CSV).
- Suporte a múltiplas moedas.
- Modo offline/PWA com service worker.
- Orçamentos compartilhados para domicílio ou família.
- Integração com Open Finance / Open Banking para o Brasil.

## Infraestrutura

- Instrumentação de Web Vitals (CLS, LCP, FID) para monitoramento de performance.
- Correlation ID entre serviços encaminhado do backend para erros do frontend.
- Feature flags do frontend para rollout gradual de novas features.
