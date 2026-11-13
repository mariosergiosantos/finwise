import { useMemo } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { foldBreakdown, seriesColor, type BreakdownItem } from "@/lib/chart-theme";

interface BreakdownDonutProps {
  data: BreakdownItem[];
  formatValue: (value: number) => string;
  /** Texto para leitores de tela, descrevendo o que o gráfico compõe. */
  label: string;
}

const percentFormatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/**
 * Composição em rosca com rótulos sempre visíveis ao lado (nome, valor e %).
 * A lista não é enfeite: algumas cores da paleta ficam abaixo de 3:1 de contraste
 * sobre o fundo, e a cor nunca pode ser o único jeito de identificar uma fatia.
 */
export function BreakdownDonut({ data, formatValue, label }: BreakdownDonutProps) {
  const slices = useMemo(() => foldBreakdown(data), [data]);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);

  return (
    <div className="grid items-center gap-6 sm:grid-cols-[160px_minmax(0,1fr)]">
      <div className="mx-auto h-[160px] w-[160px]" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              innerRadius={52}
              outerRadius={76}
              paddingAngle={slices.length > 1 ? 2 : 0}
              stroke="hsl(var(--card))"
              isAnimationActive={false}
            >
              {slices.map((slice, index) => (
                <Cell key={slice.name} fill={seriesColor(index)} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: number) => formatValue(value)}
              contentStyle={{
                background: "hsl(var(--popover))",
                border: "1px solid hsl(var(--border))",
                borderRadius: "6px",
                fontSize: "12px",
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <ul aria-label={label} className="divide-y text-sm">
        {slices.map((slice, index) => (
          <li key={slice.name} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: seriesColor(index) }} />
            <span className="min-w-0 flex-1 truncate text-foreground">{slice.name}</span>
            <span className="num shrink-0 text-foreground">{formatValue(slice.value)}</span>
            <span className="num w-12 shrink-0 text-right text-muted-foreground">
              {total > 0 ? `${percentFormatter.format((slice.value / total) * 100)}%` : "—"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
