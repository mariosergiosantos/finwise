import { Link } from "react-router-dom";
import { usePlans } from "@/hooks/usePlans";
import { usePromotions } from "@/hooks/usePromotions";
import { useAuditLog } from "@/hooks/useAuditLog";
import { useBillingMetrics } from "@/hooks/useBillingMetrics";
import { PageHeader } from "@/components/layout/PageHeader";
import { Stat, StatRow } from "@/components/data/Stat";
import { EmptyState } from "@/components/data/EmptyState";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { chartTheme, formatAxisValue } from "@/lib/chart-theme";

const AUDIT_ROWS_ON_DASHBOARD = 6;

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function formatOptionalCurrency(value: number | null | undefined): string {
  return value === null || value === undefined ? "N/A" : formatCurrency(value);
}

function formatCount(value: number): string {
  return value.toLocaleString("pt-BR");
}

function formatPercent(value: number | null): string {
  return value === null
    ? "N/A"
    : `${value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

interface RevenueTooltipEntry { value: number }
const RevenueTooltip = ({ active, payload, label }: { active?: boolean; payload?: RevenueTooltipEntry[]; label?: string }) => {
  if (active && payload && payload.length) {
    return (
      <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-sm">
        <p className="font-medium text-foreground">{label}</p>
        <p className="num mt-1 text-muted-foreground">
          Receita: <span className="font-medium text-foreground">{formatCurrency(payload[0]?.value)}</span>
        </p>
      </div>
    );
  }
  return null;
};

function CatalogRow({ label, value, to }: { label: string; value: number; to: string }) {
  return (
    <Link
      to={to}
      className="flex items-baseline justify-between gap-4 py-3 text-sm transition-colors first:pt-0 last:pb-0 hover:text-primary"
    >
      <span className="text-muted-foreground">{label}</span>
      <span className="num font-medium text-foreground">{value}</span>
    </Link>
  );
}

export default function DashboardPage() {
  const { data: plans } = usePlans();
  const { data: promotions } = usePromotions();
  const { data: auditLog } = useAuditLog({ limit: 10 });
  const { data: billingMetrics, isLoading: billingLoading } = useBillingMetrics(6);

  const activePlans = plans?.filter(p => p.isActive).length ?? 0;
  const activePromotions = promotions?.filter(p => p.status === "ACTIVE").length ?? 0;

  const snapshot = billingMetrics?.snapshot;
  const revenueByMonth = billingMetrics?.revenueByMonth ?? [];
  const auditEntries = auditLog?.data?.slice(0, AUDIT_ROWS_ON_DASHBOARD) ?? [];

  return (
    <div className="space-y-8">
      <PageHeader title="Dashboard" description="Receita recorrente e base de assinantes" />

      <section aria-label="Métricas de negócio" className="space-y-6">
        <Stat
          size="hero"
          label="Receita recorrente mensal (MRR)"
          value={formatCurrency(snapshot?.mrr ?? 0)}
          loading={billingLoading}
        />
        <StatRow className="border-t pt-5">
          <Stat
            label="Assinantes ativos"
            value={formatCount(snapshot?.activeSubscribers.total ?? 0)}
            hint={`PRO: ${snapshot?.activeSubscribers.pro ?? 0} · FAMILY: ${snapshot?.activeSubscribers.family ?? 0}`}
            loading={billingLoading}
          />
          <Stat
            label="Trials em andamento"
            value={formatCount(snapshot?.trialSubscribers.total ?? 0)}
            hint={`PRO: ${snapshot?.trialSubscribers.pro ?? 0} · FAMILY: ${snapshot?.trialSubscribers.family ?? 0}`}
            loading={billingLoading}
          />
          <Stat
            label={`Churn (${snapshot?.churn.periodDays ?? 30} dias)`}
            value={formatPercent(snapshot?.churn.ratePercent ?? null)}
            hint={`${snapshot?.churn.scheduledCancellations ?? 0} cancelamento(s) agendado(s)`}
            loading={billingLoading}
          />
          <Stat
            label="ARPU"
            value={formatOptionalCurrency(snapshot?.arpu)}
            hint="Receita média por assinante"
            loading={billingLoading}
          />
          <Stat
            label="LTV"
            value={formatOptionalCurrency(snapshot?.ltv)}
            hint="Ciclo de vida estimado"
            loading={billingLoading}
          />
        </StatRow>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Receita mensal</CardTitle>
            <p className="text-sm text-muted-foreground">
              Faturas pagas nos últimos {revenueByMonth.length || 6} meses
            </p>
          </CardHeader>
          <CardContent>
            {billingLoading ? (
              <Skeleton className="h-[240px] w-full" />
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={revenueByMonth} margin={{ top: 4, right: 0, left: 0, bottom: 0 }} barCategoryGap="32%">
                  <CartesianGrid vertical={false} stroke={chartTheme.grid} />
                  <XAxis dataKey="month" tick={chartTheme.tick} tickLine={false} axisLine={false} tickMargin={8} />
                  <YAxis
                    tick={chartTheme.tick}
                    tickLine={false}
                    axisLine={false}
                    width={40}
                    tickFormatter={formatAxisValue}
                  />
                  <Tooltip content={<RevenueTooltip />} cursor={{ fill: chartTheme.cursor }} />
                  <Bar dataKey="totalPaid" name="Receita" fill={chartTheme.series[0]} radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Catálogo</CardTitle>
            <p className="text-sm text-muted-foreground">O que está à venda agora</p>
          </CardHeader>
          <CardContent className="divide-y">
            <CatalogRow label="Planos ativos" value={activePlans} to="/plans" />
            <CatalogRow label="Promoções vigentes" value={activePromotions} to="/promotions" />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
          <div>
            <CardTitle>Auditoria recente</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">Últimas ações registradas no painel</p>
          </div>
          <Button asChild variant="ghost" size="sm" className="-mr-2 shrink-0 text-muted-foreground">
            <Link to="/audit-log">Ver tudo{auditLog?.total ? ` (${auditLog.total})` : ""}</Link>
          </Button>
        </CardHeader>
        <CardContent className="px-1 pb-2">
          {auditEntries.length === 0 ? (
            <EmptyState title="Nenhuma ação registrada" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Ação</TableHead>
                  <TableHead>Alvo</TableHead>
                  <TableHead className="text-right">Data</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {auditEntries.map(entry => (
                  <TableRow key={entry.id}>
                    <TableCell className="font-mono text-xs text-foreground">{entry.action}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {entry.targetType ?? "—"} {entry.targetId?.slice(0, 8)}
                    </TableCell>
                    <TableCell className="num text-right text-xs text-muted-foreground">
                      {new Date(entry.createdAt).toLocaleString("pt-BR")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
