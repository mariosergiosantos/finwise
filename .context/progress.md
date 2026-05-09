# Progress — FinWise Hub

Snapshot do estado atual do projeto. Atualizar conforme funcionalidades forem concluídas ou iniciadas.

> Última atualização: 2026-04-18

---

## ✅ Concluído

### Infraestrutura
- [x] Setup Vite + React 18 + TypeScript + Tailwind + shadcn/ui
- [x] Integração Supabase (cliente, tipos gerados, RLS implícito via `user_id`)
- [x] Autenticação completa via Supabase Auth (login, cadastro, logout, sessão persistente)
- [x] `ProtectedRoute` — guard de rota para usuários não autenticados
- [x] Layout global (`AppLayout` + `AppSidebar` colapsável) com navegação completa
- [x] 7 migrations SQL aplicadas (tabelas, enums, colunas adicionais)
- [x] Configuração de testes (Vitest + Playwright)
- [x] Criação do ADR Corporativo (Padrão Ouro de Arquitetura)
- [x] Dockerização do Frontend (Dockerfile multi-stage + Nginx)
- [x] Esteira CI/CD configurada via GitHub Actions (Lint, Test, Build)
- [x] Ativação do TypeScript Strict Mode no Frontend

### Transações
- [x] Listagem com filtro e ordenação
- [x] Criação, edição e exclusão de transações
- [x] Import bulk via fatura (` useBulkCreateTransactions`)
- [x] Campo `sub_category` adicionado
- [x] Status: `confirmed`, `pending`, `review`
- [x] Tabela `imported_files` com metadados (banco, mês/ano de referência, total)

### Dashboard
- [x] Totais do mês (receitas, despesas, saldo)
- [x] Gráfico de fluxo de caixa — 6 meses retroativos
- [x] Cards de resumo
- [x] Integração com módulos de Investimentos e Financiamentos para net worth

### Importação de Faturas (ImportInbox)
- [x] Upload de arquivo (PDF/CSV) via `useInvoiceUpload`
- [x] Exibição de transações parseadas para revisão
- [x] Confirmação e persistência via `useBulkCreateTransactions`
- [x] Histórico de arquivos importados

### Orçamentos (Budgets)
- [x] CRUD de orçamentos por categoria/mês/ano
- [x] Schema simplificado (migration `simplify_budgets`)

### Investimentos
- [x] CRUD completo de investimentos
- [x] Tipos: renda fixa, variável, fundos, poupança, crypto, outros
- [x] Status: ativo, resgatado, vencido
- [x] Taxas pré/pós/híbrido
- [x] Gráficos de alocação por tipo e instituição

### Financiamentos
- [x] CRUD completo de financiamentos
- [x] Tipos: imóvel, veículo, pessoal, educação, outros
- [x] Controle de parcelas pagas/total
- [x] Status: ativo, quitado, cancelado

### Análise / BI (Analysis)
- [x] Regra 50-30-20 (`useFinancialRule`)
- [x] SaaS Hunter — detecção de assinaturas (`useSaaSHunter`)
- [x] Variância orçamentária (`useBudgetVariance`)
- [x] AI Insights — listagem e geração via backend (`useAIInsights`, `useGenerateAIInsights`)
- [x] Tabela `ai_insights` (migration `create_ai_insights`)

### Perfis
- [x] Tabela `profiles` criada (migration inicial)

---

## 🚧 Em Andamento / Incompleto

### Perfis / Configurações
- [ ] Página de Settings (tela de configurações está no sidebar mas sem rota/página)
- [ ] Upload de avatar do usuário
- [ ] Edição de `display_name`
- [ ] Hook `useProfile` dedicado

### Backend Fastify (repositório separado)
- [ ] Repositório do backend não está neste monorepo — dependência externa
- [ ] Sem documentação de setup do backend no README atual
- [ ] Fallback Gemini → Ollama: status de implementação desconhecido

### Testes
- [ ] Cobertura de testes unitários dos hooks (pasta `src/test/` existe mas conteúdo não confirmado)
- [ ] Testes E2E com Playwright não configurados para fluxos críticos
- [ ] Nenhum teste smoke para autenticação

### UX / Polish
- [x] Padronização da entrada de datas para o formato brasileiro (dd/mm/yyyy)
- [x] Aceitação de vírgula (',') como separador decimal nos inputs de valores financeiros
- [ ] Skeleton loading states consistentes em todas as páginas
- [ ] Tratamento de erro unificado (hoje cada hook lança exceção individualmente)
- [ ] Página NotFound sem link de retorno
- [ ] README desatualizado (menciona Groq/Axios que não estão no `package.json` atual)

### Infraestrutura
- [ ] Variável `VITE_GROQ_API_KEY` no README mas não confirmada em uso no frontend
- [ ] `bun.lock` e `package-lock.json` coexistem — definir package manager oficial
- [ ] CI/CD não configurado (sem `.github/workflows/`)
- [ ] Deploy / ambiente de produção não documentado

---

## ⚠️ Débitos Técnicos (ADR Compliance)

### Infraestrutura
- [x] Criar `Dockerfile` multi-stage para o Frontend (`finwise-hub`)
- [x] Configurar GitHub Actions (CI/CD) para o Frontend
- [ ] Desenvolver manifestos de orquestração (Kubernetes / Helm Charts)
- [ ] Padronizar gerenciador de pacotes no Frontend (remover `bun.lock` ou `package-lock.json`)

### Código e Qualidade
- [x] Habilitar `strict: true` no `tsconfig.json` do Frontend e corrigir tipos
- [ ] Implementar cobertura de testes unitários mínima de 85% no Frontend
- [ ] Refatorar Hooks de integração para seguir padrão Ports & Adapters (Hexagonal Lite)

### Observabilidade
- [ ] Configurar monitoramento de Web Vitals e Logs estruturados no Frontend
- [ ] Implementar Tracing (Correlation ID) cross-service entre FE e BE

---

## 💡 Backlog / Próximas Features Sugeridas

- [ ] Metas financeiras (savings goals)
- [ ] Notificações / alertas de orçamento estourado
- [ ] Exportação de relatórios (PDF/Excel)
- [ ] Suporte multi-moeda
- [ ] Modo offline / PWA
- [ ] Compartilhamento de orçamento entre usuários (família)
- [ ] Integração direta com Open Finance / OpenBanking Brasil
- [ ] Dark mode toggle (next-themes já está instalado)

---

## 📊 Cobertura por Módulo

| Módulo | Backend (Supabase) | Frontend (UI) | Testes |
|---|---|---|---|
| Auth | ✅ | ✅ | ❌ |
| Transações | ✅ | ✅ | ❌ |
| Dashboard | ✅ | ✅ | ❌ |
| Importação | ✅ | ✅ | ❌ |
| Orçamentos | ✅ | ✅ | ❌ |
| Análise BI | ✅ (backend ext.) | ✅ | ❌ |
| Investimentos | ✅ | ✅ | ❌ |
| Financiamentos | ✅ | ✅ | ❌ |
| Perfil/Settings | ✅ (tabela) | ❌ | ❌ |
