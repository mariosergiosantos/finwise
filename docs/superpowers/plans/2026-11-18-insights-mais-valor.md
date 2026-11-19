# Insights da IA com mais valor

Branch: `feat/insights-mais-valor`. Princípio, o mesmo do chat: **todo número e todo achado são calculados no
core-finance; o modelo só escolhe, prioriza e redige. A economia em R$ vem do sinal, nunca do modelo.**

## Problema

- `buildInsightsContext` (core-finance, `analytics.service.ts`) mandava só os percentuais do 50-30-20, as
  assinaturas, a variação dos orçamentos e 70 transações cruas. O modelo somava sozinho, e os números saíam
  vagos ou inventados.
- O prompt (`ai-service/.../financial-insight.service.ts`) era genérico, com descrição de 140 caracteres e
  `savingsAmount` sem unidade, que o Dashboard mostra como "/ano".

## Contrato 1: `GET /internal/sync/analytics-context?userId=` (core → ai-service)

Mesmo endpoint e mesmo emissor permitido (`ai-service`). Corpo novo:

```ts
interface InsightsContext {
  period: {
    today: string;            // YYYY-MM-DD, dia civil em America/Sao_Paulo
    dayOfMonth: number;       // dia civil em America/Sao_Paulo
    daysInMonth: number;      // do mês de hoje (America/Sao_Paulo)
    focus: 'current_month' | 'last_closed_month'; // last_closed_month quando dayOfMonth <= 7
    label: string;            // ex.: "novembro de 2026 (dia 18 de 30)" ou "outubro de 2026 (mês fechado)"
    from: string; to: string; // YYYY-MM-DD do mês analisado
  };
  summary: {
    income: number; expenses: number; net: number;   // reais, 2 casas, do mês analisado
    savingsRatePercent: number | null;               // null quando income = 0
    projectedMonthExpenses: number | null;           // só com focus = current_month; null no mês fechado
    avgMonthlyExpenses: number | null;               // média dos até 3 meses anteriores com gasto
    monthsOfHistory: number;                         // meses com transações nos últimos 12
    transactionCount: number;                        // do mês analisado
  };
  signals: InsightSignal[];   // ordenados: severity (high > medium > low), depois maior estimatedMonthlySavings; no máximo 15
}

type InsightSignalKind =
  | 'budget_over' | 'budget_at_risk'
  | 'category_spike' | 'category_drop' | 'merchant_spike'
  | 'subscription_increased' | 'subscription_duplicate' | 'subscriptions_total'
  | 'plan_gap' | 'spending_pace' | 'negative_cashflow'
  | 'goal_behind' | 'goal_overdue' | 'goal_near'
  | 'card_limit_high' | 'fixed_costs_high' | 'large_expense'
  | 'emergency_reserve_low' | 'idle_cash'
  | 'unclassified_high' | 'good_savings_rate';

type InsightTarget = 'budgets' | 'analysis' | 'goals' | 'accounts' | 'transactions' | 'investments' | 'financings';

interface InsightSignal {
  id: string;                 // estável e único no contexto: `${kind}` ou `${kind}:${nome}` (ex.: "budget_over:Mercado")
  kind: InsightSignalKind;
  severity: 'high' | 'medium' | 'low';
  facts: Record<string, string | number>; // números crus E as versões formatadas em pt-BR (ex.: spent: 812.4, spentLabel: "R$ 812,40")
  estimatedMonthlySavings?: number;        // reais/mês, só quando há economia concreta (assinatura que subiu, excesso do orçamento...)
  target: InsightTarget;
}
```

Texto livre (nome de estabelecimento, de meta, de conta) passa por `aiText` (`ai-tools.service.ts`). Não há
mais transações cruas no contexto.

### Regras por foco

- **Fuso**: `today`, `dayOfMonth` e `focus` usam o dia civil em `America/Sao_Paulo` (23:30 do dia 30 em São
  Paulo ainda é dia 30, mesmo já sendo dia 1 em UTC). Os intervalos de mês (`from`/`to`) continuam em UTC,
  porque as datas das transações são gravadas assim.
- **No mês em andamento (`current_month`) renda, saldo e fatias são parciais.** Por isso `plan_gap` (as três
  fatias), `good_savings_rate`, `goal_behind`, `negative_cashflow` e `category_drop` só saem com
  `focus = last_closed_month`.
- **Só no mês corrente e a partir do dia 15** (`PROJECTION_MIN_DAY`): `budget_at_risk` e `spending_pace`. Antes
  disso a projeção linear infla a despesa fixa do começo do mês. `spending_pace` compara a projeção só com
  `avgMonthlyExpenses` (nunca com a renda parcial): acima de 115% é `medium`, acima de 150% é `high`.
- **Nos dois focos**: os demais, inclusive `goal_overdue` e `goal_near`.
- `category_spike` não traz `estimatedMonthlySavings` (o pico pode ser pontual, e a economia seria anualizada);
  o valor está em `facts.delta`.

## Contrato 2: itens de `GET /ai-insights` e `POST /ai-insights/generate` (ai-service → hub)

Linha de `financial_insights`, com 4 colunas novas **anuláveis** (migration aditiva):

```ts
{
  id: string; userId: string; title: string; description: string;
  savingsAmount: string | number;   // Decimal do Prisma (vem como string no JSON); ANUAL = estimatedMonthlySavings * 12
  type: 'saving' | 'alert' | 'tip' | 'achievement';
  action: string | null;            // "O que fazer", até 200 caracteres
  priority: number | null;          // 1 (mais importante) a 3
  signalKind: string | null;        // kind do sinal de origem
  target: InsightTarget | null;     // tela para onde o card leva
  createdAt: string;
}
```

A lista volta ordenada por `priority` (os nulos no fim), depois por `createdAt desc`. As linhas antigas têm os
campos novos nulos.

## Tarefas

1. **core-finance**: `src/modules/analytics/insights/insight-signals.ts` (funções puras) +
   `insights-context.service.ts`; `internal-sync.routes.ts` passa a usá-lo; `buildInsightsContext` sai.
2. **ai-service**: Zod do contexto no client, prompt novo (`financial-insight.prompt.ts`), validação contra os
   sinais, migration aditiva e ordenação.
3. **finwise-hub**: card do Dashboard com ação, link, etiqueta "Conquista" e ordenação.
4. Docs: linha na tabela "Pontos Chave de Integração" do `AGENTS.md` da raiz.
