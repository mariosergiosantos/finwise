import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/data/EmptyState";
import { LegendDot } from "@/components/data/LegendDot";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { useNetWorthHistory, type NetWorthMonth } from "@/hooks/useAnalytics";
import { useFormatCurrency, useValuesVisibility } from "@/hooks/useValuesVisibility";
import { chartTheme, formatAxisValue } from "@/lib/chart-theme";
import { isUpgradeRequiredError } from "@/lib/plan-gate";

const MONTH_NAMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2027-01" -> "jan/27" */
function monthLabel(month: string): string {
  const [year, number] = month.split("-");
  return `${MONTH_NAMES[Number(number) - 1]}/${year.slice(2)}`;
}

const TOTAL_COLOR = "hsl(var(--foreground))";
// Dívidas e cartões descem abaixo do zero; a ordem é a da paleta.
const PARTS = [
  { key: "accounts", label: "Contas", color: chartTheme.series[0] },
  { key: "investments", label: "Investimentos", color: chartTheme.series[1] },
  { key: "financings", label: "Dívidas", color: chartTheme.series[2] },
  { key: "creditCards", label: "Cartões", color: chartTheme.series[3] },
] as const;

type ChartRow = { label: string; source: NetWorthMonth; total: number | null } & Record<(typeof PARTS)[number]["key"], number | null>;

function toRow(source: NetWorthMonth): ChartRow {
  // `0 - valor` em vez de `-valor`: zero negativo apareceria como "-R$ 0,00".
  const below = (value: number | null) => (value === null ? null : 0 - value);
  return {
    label: monthLabel(source.month),
    source,
    total: source.total,
    accounts: source.accounts,
    investments: source.investments,
    financings: below(source.financings),
    creditCards: below(source.creditCards),
  };
}

export function NetWorthTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: ChartRow }> }) {
  const formatCurrency = useFormatCurrency();
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;

  const money = (value: number | null) => (value === null ? "Sem registro" : formatCurrency(value));
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-sm">
      <p className="mb-1.5 font-medium text-foreground">
        {row.label}
        {row.source.current && " (hoje)"}
        {row.source.estimated && <span className="font-normal text-muted-foreground"> · estimativa</span>}
      </p>
      {PARTS.map(({ key, label, color }) => (
        <p key={key} className="num mt-1 flex items-center justify-between gap-6 text-muted-foreground">
          <LegendDot color={color} label={label} />
          <span className="font-medium text-foreground">{money(row[key])}</span>
        </p>
      ))}
      <p className="num mt-1.5 flex items-center justify-between gap-6 border-t pt-1.5 text-muted-foreground">
        <LegendDot color={TOTAL_COLOR} label="Total" />
        <span className="font-medium text-foreground">{money(row.total)}</span>
      </p>
    </div>
  );
}

/** Patrimônio mês a mês: as partes empilhadas (dívidas para baixo) e a linha do total. */
export function NetWorthChart() {
  const { data, isLoading, isError, error, refetch } = useNetWorthHistory();
  const formatCurrency = useFormatCurrency();
  const { hidden } = useValuesVisibility();

  // O convite de upgrade já aparece no resumo, logo acima.
  if (isUpgradeRequiredError(error)) return null;

  const months = data?.months ?? [];
  const rows = months.map(toRow);
  // O mês atual sempre tem total, então depois do último mês sem registro há pelo menos um completo.
  const lastPartial = months.filter((month) => month.total === null).pop();

  return (
    <Card role="region" aria-label="Evolução do patrimônio">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-x-4 gap-y-2 space-y-0">
        <div>
          <CardTitle>Evolução do patrimônio</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">Situação no fim de cada mês, até hoje</p>
        </div>
        {rows.length > 1 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
            {PARTS.map(({ key, label, color }) => <LegendDot key={key} color={color} label={label} />)}
            <LegendDot color={TOTAL_COLOR} label="Total" />
          </div>
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-[240px] w-full" />
        ) : isError ? (
          <QueryErrorState title="Não foi possível carregar a evolução" description="" className="py-6" onRetry={() => refetch()} />
        ) : rows.length < 2 ? (
          <EmptyState
            title="O histórico começa neste mês"
            description="A partir do mês que vem você acompanha aqui a evolução do seu patrimônio."
            className="py-6"
          />
        ) : (
          <>
            <div aria-hidden>
              <ResponsiveContainer width="100%" height={240}>
                <ComposedChart data={rows} stackOffset="sign" margin={{ top: 4, right: 12, left: 0, bottom: 0 }} barCategoryGap="28%">
                  <CartesianGrid vertical={false} stroke={chartTheme.grid} />
                  <XAxis dataKey="label" tick={chartTheme.tick} tickLine={false} axisLine={false} tickMargin={8} interval="equidistantPreserveStart" />
                  <YAxis
                    tick={chartTheme.tick}
                    tickLine={false}
                    axisLine={false}
                    width={48}
                    tickFormatter={(value) => (hidden ? "" : formatAxisValue(value))}
                  />
                  <Tooltip content={<NetWorthTooltip />} cursor={{ fill: chartTheme.cursor }} />
                  <ReferenceLine y={0} stroke={chartTheme.axis} />
                  {PARTS.map(({ key, label, color }) => (
                    <Bar key={key} dataKey={key} name={label} stackId="parts" fill={color} stroke="hsl(var(--card))" strokeWidth={1} maxBarSize={28} />
                  ))}
                  <Line
                    dataKey="total"
                    name="Total"
                    stroke={TOTAL_COLOR}
                    strokeWidth={2}
                    dot={{ r: 4, fill: TOTAL_COLOR, stroke: "hsl(var(--card))", strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            {/* O sr-only vai na div: numa tabela ele nao corta a largura, e a pagina transborda no celular. */}
            <div className="sr-only">
              <table>
                <caption>Patrimônio por mês</caption>
                <thead>
                  <tr>
                    <th scope="col">Mês</th>
                    {PARTS.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}
                    <th scope="col">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.source.month}>
                      <th scope="row">{row.label}</th>
                      {PARTS.map(({ key }) => <td key={key}>{row[key] === null ? "Sem registro" : formatCurrency(row[key])}</td>)}
                      <td>{row.total === null ? "Sem registro" : formatCurrency(row.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {lastPartial && (
              <p className="mt-3 text-xs text-muted-foreground">
                Até {monthLabel(lastPartial.month)} há meses sem total: o valor de investimentos ou dívidas não estava registrado.
                Neles aparecem só contas e cartões.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
