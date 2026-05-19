# Roadmap

Gaps conhecidos e trabalhos futuros. Não é uma lista de compromissos.

## Curto Prazo (Dívida de Qualidade)

- Corrigir dívida de `no-explicit-any` do ESLint em hooks e componentes remanescentes (o `useAuth.tsx` foi corrigido; a dívida ainda existe em outros arquivos — execute `npm.cmd run lint` para ver a lista atual).
- Aumentar cobertura de `Settings.tsx` (branches: 11.11%, functions: 10%) — a aba Personalização precisa de testes de behavior.
- Aumentar cobertura de `Transactions.tsx` (functions: 12.5%) — filtros e edição inline sem testes.
- Adicionar cobertura E2E com Playwright para os fluxos críticos de auth e transações.
- Implementar estados de skeleton de carregamento consistentes entre páginas.
- Centralizar tratamento de erros (error boundary ou padrão compartilhado de exibição de erros).

## Gaps de Produto

- **Aba de conta/perfil em Settings:** `useProfile` existe com `useUpdateProfile`, `useChangePassword` e `useUploadAvatar`, mas a UI da aba ainda não foi implementada.
- **Endpoints LGPD no backend:** exportação de dados (`POST /auth/export`), deleção de conta (`DELETE /auth/account`) e histórico de consentimento (`GET /auth/consent-history`) — frontend pronto, backend pendente.
- Edição de perfil com upload de avatar (depende da aba de conta acima).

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

---

## Concluído (referência histórica)

- ~~Toggle de modo escuro na UI~~ — `AppearanceTab` implementado, `next-themes` conectado (2026-05-18).
- ~~Página de configurações/perfil: rota e componente de página~~ — Settings com abas Aparência, Privacidade e Personalização (2026-05-18).
- ~~Adicionar hook `useCategories` que busca do `GET /categories`~~ — `useUserCategories` implementado com CRUD completo (2026-05-19).
- ~~`useAuth.tsx` com tipos `any` para parâmetros de credenciais~~ — corrigido (2026-05-14).
- ~~Pacote LGPD: consentimento, páginas legais, exportação/deleção de dados~~ — frontend completo (2026-05-14).
- ~~`console.error` em `ImportInbox.tsx`~~ — removido; erro exposto via `toast.error` (2026-05-19).
- ~~`formatCurrency`/`formatDate` em `mock-data.ts`~~ — migradas para `src/lib/utils.ts`; funções locais duplicadas em `Investments` e `Financings` removidas (2026-05-19).
- ~~Dois sistemas de toast (`useToast` + `sonner`)~~ — `ImportInbox` migrado para `sonner`; sistema unificado (2026-05-19).
- ~~`src/lib/mock-data.ts` com dados estáticos de fixture~~ — arquivo removido; dropdowns de categoria em `Budgets`, `Transactions` e `ImportInbox` migrados para `useFlatCategories` de `useUserCategories` (2026-05-19).
- ~~Quebras de domínio em hooks~~ — `useCategories`/`Category`/`flattenCategories` removidos de `useTransactions.ts`; `useFlatCategories` centralizado em `useUserCategories.ts`; tabela de domínios documentada em `react-query-hooks/SKILL.md` e `page-development/SKILL.md` (2026-05-19).
