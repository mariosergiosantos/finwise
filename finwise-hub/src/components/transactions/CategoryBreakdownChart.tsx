import { useMemo } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/data/EmptyState";
import { LegendDot } from "@/components/data/LegendDot";
import { chartTheme } from "@/lib/chart-theme";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import type { CategoryBreakdownItem } from "@/hooks/useTransactions";
import { normalizeCategoryBreakdown } from "@/components/transactions/category-breakdown";

const INCOME_COLOR = chartTheme.series[0];
const EXPENSES_COLOR = chartTheme.series[1];

interface TooltipPayloadEntry {
  dataKey?: string | number;
  value?: number;
}

/** Tooltip exibido ao passar o mouse em uma categoria, omitindo séries zeradas. */
export function CategoryBreakdownTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
}) {
  const formatCurrency = useFormatCurrency();
  if (!active || !payload || payload.length === 0) return null;

  const income = Number(payload.find((entry) => entry.dataKey === "income")?.value ?? 0);
  const expense = Number(payload.find((entry) => entry.dataKey === "expense")?.value ?? 0);

  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-sm">
      <p className="mb-1.5 font-medium text-foreground">{label}</p>
      {income > 0 && (
        <p className="num flex items-center justify-between gap-6 text-muted-foreground">
          <LegendDot color={INCOME_COLOR} label="Entradas" />
          <span className="font-medium text-foreground">{formatCurrency(income)}</span>
        </p>
      )}
      {expense > 0 && (
        <p className={income > 0 ? "num mt-1 flex items-center justify-between gap-6 text-muted-foreground" : "num flex items-center justify-between gap-6 text-muted-foreground"}>
          <LegendDot color={EXPENSES_COLOR} label="Saídas" />
          <span className="font-medium text-foreground">{formatCurrency(expense)}</span>
        </p>
      )}
    </div>
  );
}

interface CategoryBreakdownChartProps {
  items: CategoryBreakdownItem[];
  loading?: boolean;
}

/**
 * Gráfico de barras horizontais mostrando entradas (receitas) e saídas (despesas)
 * por categoria no período e filtros selecionados.
 */
export function CategoryBreakdownChart({ items, loading = false }: CategoryBreakdownChartProps) {
  const formatCurrency = useFormatCurrency();
  const data = useMemo(() => normalizeCategoryBreakdown(items), [items]);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <CardTitle className="text-sm font-medium">Receitas e gastos por categoria</CardTitle>
        <div className="flex shrink-0 items-center gap-4">
          <LegendDot color={INCOME_COLOR} label="Entradas" />
          <LegendDot color={EXPENSES_COLOR} label="Saídas" />
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-[180px] w-full" />
        ) : data.length === 0 ? (
          <EmptyState title="Sem movimentações no período" className="py-6" />
        ) : (
          <ResponsiveContainer width="100%" height={Math.max(180, data.length * 44)}>
            <BarChart
              layout="vertical"
              data={data}
              margin={{ top: 0, right: 16, left: 8, bottom: 0 }}
              barGap={2}
            >
              <CartesianGrid horizontal={false} stroke={chartTheme.grid} />
              <XAxis
                type="number"
                tickFormatter={(v) => formatCurrency(v)}
                tick={chartTheme.tick}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={110}
                tick={{ ...chartTheme.tick, fill: "hsl(var(--foreground))" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip cursor={{ fill: chartTheme.cursor }} content={<CategoryBreakdownTooltip />} />
              <Bar dataKey="income" name="Entradas" fill={INCOME_COLOR} radius={[0, 4, 4, 0]} maxBarSize={18} />
              <Bar dataKey="expense" name="Saídas" fill={EXPENSES_COLOR} radius={[0, 4, 4, 0]} maxBarSize={18} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
