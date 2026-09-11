# 📊 Relatório Consolidado — Alterações Git (Últimos 2 Dias)

**Data da análise:** 10 de Maio de 2026  
**Branch:** main  
**Repositório:** finwise-hub  
**Autor:** Mário Sérgio

---

## Resumo Executivo

| Métrica | Valor |
|---|---|
| Total de Commits | 12 |
| Total de Arquivos Alterados | ~50 |
| Linhas Inseridas | ~3.277 |
| Linhas Removidas | ~679 |

---

## Distribuição de Alterações

| Tipo | Quantidade |
|---|---|
| Novas Features | 10 commits |
| Bug Fixes (embutidos) | 5 bugs corrigidos |
| Refatoração significativa | 3 commits |
| Documentação | 3 commits |
| Infraestrutura / Config | 1 commit |

---

## Áreas do Stack Impactadas

| Área | Commits | Tecnologia / Componente Afetado |
|---|---|---|
| Hooks (TanStack Query) | 7 | `useTransactions`, `useAnalytics`, `useBudgets`, `useInvestments`, `useFinancings`, `useAuth` |
| Pages (React) | 10 | Transactions, Analysis, ImportInbox, Budgets, Financings, Investments, NotFound |
| Core (api.ts / auth) | 2 | Refresh token queue, evento de logout programático |
| Testes (Vitest) | 1 | 16 arquivos, ~1.968 linhas de testes |
| Componentes UI (Shadcn) | 2 | `DateInput`, `AlertDialog` |

---

## ⏱️ Tempo Consolidado

| # | Commit | Mensagem | Impl. | Testes | Review | **Total** |
|---|--------|----------|-------|--------|--------|-----------|
| 12 | `cab25ed` | Transaction hooks + investments page | 0,5h | 0,25h | 0,25h | **1,0h** |
| 11 | `085081` | Auth refresh token + suíte de testes | 3,0h | 5,5h | 1,5h | **10,0h** |
| 10 | `03f229` | Paginação nos hooks de financings, investments e transactions | 2,5h | 1,5h | 1,0h | **5,0h** |
| 9 | `bd85c69` | Componente DateInput + integração nas páginas | 2,0h | 1,0h | 0,5h | **3,5h** |
| 8 | `d7ce8d6` | Fix de inputs decimais (vírgula como separador) | 1,0h | 0,5h | 0,5h | **2,0h** |
| 7 | `508f8d3` | Gráficos PieChart de alocação em Investimentos | 1,5h | 0,5h | 0,5h | **2,5h** |
| 6 | `90be8cc` | Reorganização da UI de paginação nas 3 páginas | 0,75h | 0,25h | 0,25h | **1,25h** |
| 5 | `a1a14ac` | Substituição de `window.confirm` por AlertDialog | 1,0h | 0,5h | 0,5h | **2,0h** |
| 4 | `52cb6cb` | Internacionalização NotFound + remoção de migrations | 0,25h | 0,25h | 0,75h | **1,25h** |
| 3 | `2b8f996` | Analytics dashboard, transactions listing e hooks | 3,5h | 1,5h | 1,5h | **6,5h** |
| 2 | `9f5c8ab` | Hook `useAnalyticsOverview` + refatoração Analysis.tsx | 2,5h | 1,0h | 1,0h | **4,5h** |
| 1 | `cdfee45` | Campo `billingDate` em ImportInbox e Transactions | 0,5h | 0,25h | 0,25h | **1,0h** |
| | | **TOTAIS** | **19,0h** | **13,0h** | **8,5h** | **40,5h** |

### Breakdown de Testes

| Tipo | Horas |
|---|---|
| Unitários | ~9,0h |
| Integração / Smoke | ~3,0h |
| Manual / Visual | ~1,0h |
| **Total** | **13,0h** |

---

## Timeline Estimado

| Cenário | Estimativa |
|---|---|
| Trabalho focado, sem interrupções (~8h/dia) | **~5 dias úteis** |
| Com reuniões, context switching e feedback loops | **~8–10 dias calendário** |

---

## Complexidade por Commit

| Nível | Commits | Hashes |
|---|---|---|
| Trivial | 4 | `cdfee45`, `52cb6cb`, `90be8cc`, `cab25ed` |
| Baixa | 3 | `a1a14ac`, `508f8d3`, `d7ce8d6` |
| Média | 2 | `9f5c8ab`, `bd85c69` |
| Alta | 3 | `2b8f996`, `03f229`, `085081` |
| Muito Alta | 0 | — |

---

## Riscos Identificados

| Risco | Nível | Descrição |
|---|---|---|
| Bug latente no `billingDate` em dezembro | **Médio** | `parseInt(refMonth) + 1` resulta em `13` no mês 12. Não há tratamento de boundary. |
| Breaking change de contrato de hook | **Médio** | Commit `03f229` alterou retorno de `data[]` para `{ data[], meta }`. Consumidores não atualizados falham silenciosamente. |
| Deleção das Supabase migrations | **Baixo–Médio** | Histórico de schema SQL perdido permanentemente. Risco médio se algum ambiente ainda usar Supabase diretamente. |
| Validação ausente em inputs decimais | **Baixo** | Aceita qualquer string; formatos como `1.234,56` geram `NaN` silencioso no payload enviado ao backend. |
| Dupla chamada de funções no PieChart | **Baixo** | `getTypeChartData()` e `getInstitutionChartData()` são chamadas duas vezes por render sem `useMemo`. |

---

## Recomendações

1. **Fix imediato do `billingDate` em dezembro**
   ```ts
   const nextMonth = parseInt(refMonth) + 1;
   const billingYear = nextMonth > 12 ? parseInt(refYear) + 1 : refYear;
   const billingMonth = String(nextMonth > 12 ? 1 : nextMonth).padStart(2, '0');
   const billingDate = `${billingYear}-${billingMonth}-01`;
   ```

2. **Validação dos inputs decimais** — usar regex antes do `parseFloat` para dar feedback ao usuário:
   ```ts
   if (!/^[\d]+([,.][\d]+)?$/.test(value)) return; // formato inválido
   ```

3. **Memoizar dados de chart** — envolver `getTypeChartData()` e `getInstitutionChartData()` em `useMemo` dependente de `summary` para evitar recálculo duplo no render.

4. **Testes de integração para o refresh token** — simular 2–3 requests 401 concorrentes para garantir que apenas 1 refresh seja disparado (valida o padrão de fila de Promise do `api.ts`).

5. **Testes unitários para `DateInput`** — o componente tem lógica não trivial (evento sintético, conversão ISO↔BR) que merece cobertura própria em `src/test/`.

---

## Observações Especiais

- O volume de trabalho dos 2 dias é expressivo: **12 commits, ~3.277 linhas inseridas**, spanning autenticação, hooks, UI e testes. Isso sugere uma sessão de desenvolvimento intenso, possivelmente assistida por IA (Claude Code), o que explica a velocidade — mas também aumenta a importância de um **review humano cuidadoso**, especialmente nos commits de alta complexidade (`2b8f996`, `03f229`, `085081`).

- O commit `085081` (suíte de testes) é o **maior investimento em qualidade** do período: estabelece a base de 119 testes e ~60,92% de cobertura documentados no histórico do projeto.

- A sequência de commits revela um padrão de desenvolvimento iterativo bem definido: **infraestrutura de dados → lógica de negócio → UI → polish → testes**, o que é sinal de maturidade no processo de desenvolvimento.
