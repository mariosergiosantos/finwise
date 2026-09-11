import { usePlans } from "@/hooks/usePlans";
import { usePromotions } from "@/hooks/usePromotions";
import { useAuditLog } from "@/hooks/useAuditLog";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useBillingMetrics } from "@/hooks/useBillingMetrics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Package, Tag, ScrollText, DollarSign, Users, UserCheck, TrendingDown, Gauge } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function formatPercent(value: number | null): string {
  return value === null ? "N/A" : `${value.toFixed(2)}%`;
}

interface RevenueTooltipEntry { value: number }
const RevenueTooltip = ({ active, payload, label }: { active?: boolean; payload?: RevenueTooltipEntry[]; label?: string }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-card border rounded-lg p-3 shadow-lg">
        <p className="text-sm font-semibold text-foreground mb-1">{label}</p>
        <p className="text-xs text-muted-foreground">Receita: {formatCurrency(payload[0]?.value)}</p>
      </div>
    );
  }
  return null;
};

function MetricCard({ title, icon: Icon, loading, children }: {
  title: string; icon: React.ElementType; loading: boolean; children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <Icon size={16} className="text-accent" />
      </CardHeader>
      <CardContent>
        {loading ? <Skeleton className="h-8 w-24" /> : children}
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const { admin } = useAdminAuth();
  const { data: plans } = usePlans();
  const { data: promotions } = usePromotions();
  const { data: auditLog } = useAuditLog({ limit: 10 });
  const { data: billingMetrics, isLoading: billingLoading } = useBillingMetrics(6);

  const activePlans = plans?.filter(p => p.isActive).length ?? 0;
  const activePromotions = promotions?.filter(p => p.status === "ACTIVE").length ?? 0;

  const snapshot = billingMetrics?.snapshot;
  const revenueByMonth = billingMetrics?.revenueByMonth ?? [];

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-heading font-semibold">Dashboard</h1>
        <p className="text-muted-foreground text-sm">Bem-vindo, {admin?.email}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Planos Ativos</CardTitle>
            <Package size={16} className="text-accent" />
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-heading font-bold">{activePlans}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Promoções Vigentes</CardTitle>
            <Tag size={16} className="text-accent" />
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-heading font-bold">{activePromotions}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Ações Recentes</CardTitle>
            <ScrollText size={16} className="text-accent" />
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-heading font-bold">{auditLog?.total ?? 0}</p>
          </CardContent>
        </Card>
      </div>

      <div>
        <h2 className="text-lg font-heading font-semibold mb-3">Métricas de Negócio</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard title="MRR" icon={DollarSign} loading={billingLoading}>
            <p className="text-2xl font-heading font-bold">{formatCurrency(snapshot?.mrr ?? 0)}</p>
            <p className="text-xs text-muted-foreground mt-1">
              ARPU: {snapshot?.arpu !== null && snapshot?.arpu !== undefined ? formatCurrency(snapshot.arpu) : "N/A"}
            </p>
          </MetricCard>

          <MetricCard title="Assinantes Ativos" icon={Users} loading={billingLoading}>
            <p className="text-2xl font-heading font-bold">{snapshot?.activeSubscribers.total ?? 0}</p>
            <p className="text-xs text-muted-foreground mt-1">
              PRO: {snapshot?.activeSubscribers.pro ?? 0} · FAMILY: {snapshot?.activeSubscribers.family ?? 0}
            </p>
          </MetricCard>

          <MetricCard title="Trials em Andamento" icon={UserCheck} loading={billingLoading}>
            <p className="text-2xl font-heading font-bold">{snapshot?.trialSubscribers.total ?? 0}</p>
            <p className="text-xs text-muted-foreground mt-1">
              PRO: {snapshot?.trialSubscribers.pro ?? 0} · FAMILY: {snapshot?.trialSubscribers.family ?? 0}
            </p>
          </MetricCard>

          <MetricCard title="Churn do Período" icon={TrendingDown} loading={billingLoading}>
            <p className="text-2xl font-heading font-bold">{formatPercent(snapshot?.churn.ratePercent ?? null)}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {snapshot?.churn.scheduledCancellations ?? 0} cancelamento(s) agendado(s) · últimos {snapshot?.churn.periodDays ?? 30} dias
            </p>
          </MetricCard>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-4">
          <MetricCard title="LTV" icon={Gauge} loading={billingLoading}>
            <p className="text-2xl font-heading font-bold">
              {snapshot?.ltv !== null && snapshot?.ltv !== undefined ? formatCurrency(snapshot.ltv) : "N/A"}
            </p>
            <p className="text-xs text-muted-foreground mt-1">Valor do ciclo de vida estimado</p>
          </MetricCard>

          <Card className="md:col-span-3">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-heading">Receita Mensal</CardTitle>
              <p className="text-xs text-muted-foreground">Faturas pagas nos últimos {revenueByMonth.length || 6} meses</p>
            </CardHeader>
            <CardContent>
              {billingLoading ? (
                <Skeleton className="h-[220px] w-full" />
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart data={revenueByMonth} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(160, 84%, 39%)" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="hsl(160, 84%, 39%)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(220, 13%, 91%)" />
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke="hsl(220, 9%, 46%)" />
                    <YAxis tick={{ fontSize: 12 }} stroke="hsl(220, 9%, 46%)" tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                    <Tooltip content={<RevenueTooltip />} />
                    <Area type="monotone" dataKey="totalPaid" stroke="hsl(160, 84%, 39%)" fillOpacity={1} fill="url(#revenueGrad)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Últimas Ações de Auditoria</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {auditLog?.data?.slice(0, 10).map(entry => (
              <div key={entry.id} className="flex items-center justify-between text-sm py-1 border-b border-border last:border-0">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-xs font-mono">{entry.action}</Badge>
                  <span className="text-muted-foreground">{entry.targetType} {entry.targetId?.slice(0, 8)}</span>
                </div>
                <span className="text-muted-foreground text-xs">
                  {new Date(entry.createdAt).toLocaleString("pt-BR")}
                </span>
              </div>
            ))}
            {!auditLog?.data?.length && (
              <p className="text-muted-foreground text-sm">Nenhuma ação registrada.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
