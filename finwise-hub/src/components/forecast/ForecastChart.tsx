import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { LegendDot } from "@/components/data/LegendDot";
import type { CashForecast } from "@/hooks/useCashForecast";
import { useFormatCurrency, useValuesVisibility } from "@/hooks/useValuesVisibility";
import { chartTheme, formatAxisValue } from "@/lib/chart-theme";
import { formatDate } from "@/lib/utils";

type Day = CashForecast["days"][number];

const LINES = [
  { key: "certain", label: "Só compromissos", color: chartTheme.series[0] },
  { key: "realistic", label: "Com gastos do dia a dia", color: chartTheme.series[1] },
] as const;

/** "2027-01-05" -> "05/01" */
const shortDate = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`;

export function ForecastTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: Day }> }) {
  const formatCurrency = useFormatCurrency();
  const day = payload?.[0]?.payload;
  if (!active || !day) return null;

  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-sm">
      <p className="mb-1.5 font-medium text-foreground">{formatDate(day.date)}</p>
      {LINES.map(({ key, label, color }) => {
        const value = day[key];
        return value === null ? null : (
          <p key={key} className="num mt-1 flex items-center justify-between gap-6 text-muted-foreground">
            <LegendDot color={color} label={label} />
            <span className="font-medium text-foreground">{formatCurrency(value)}</span>
          </p>
        );
      })}
    </div>
  );
}

/** Saldo previsto dia a dia, nas duas linhas. */
export function ForecastChart({ days }: { days: Day[] }) {
  const formatCurrency = useFormatCurrency();
  const { hidden } = useValuesVisibility();
  const lines = LINES.filter(({ key }) => days.some((day) => day[key] !== null));

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        {lines.map(({ key, label, color }) => <LegendDot key={key} color={color} label={label} />)}
      </div>
      <div aria-hidden>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={days} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={chartTheme.grid} />
            <XAxis dataKey="date" tickFormatter={shortDate} tick={chartTheme.tick} tickLine={false} axisLine={false} tickMargin={8} interval="equidistantPreserveStart" minTickGap={24} />
            <YAxis tick={chartTheme.tick} tickLine={false} axisLine={false} width={48} tickFormatter={(value) => (hidden ? "" : formatAxisValue(value))} />
            <Tooltip content={<ForecastTooltip />} cursor={{ stroke: chartTheme.axis }} />
            <ReferenceLine y={0} stroke={chartTheme.axis} />
            {lines.map(({ key, label, color }) => (
              <Line key={key} dataKey={key} name={label} stroke={color} strokeWidth={2} dot={false} activeDot={{ r: 4 }} type="stepAfter" isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {/* O sr-only vai na div: numa tabela ele nao corta a largura, e a pagina transborda no celular. */}
      <div className="sr-only">
        <table>
          <caption>Saldo previsto por dia</caption>
          <thead>
            <tr>
              <th scope="col">Dia</th>
              {lines.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date}>
                <th scope="row">{formatDate(day.date)}</th>
                {lines.map(({ key }) => <td key={key}>{formatCurrency(day[key] ?? 0)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
