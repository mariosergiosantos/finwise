import { usePlans } from "@/hooks/usePlans";
import { usePromotions } from "@/hooks/usePromotions";
import { useAuditLog } from "@/hooks/useAuditLog";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Package, Tag, ScrollText } from "lucide-react";

export default function DashboardPage() {
  const { admin } = useAdminAuth();
  const { data: plans } = usePlans();
  const { data: promotions } = usePromotions();
  const { data: auditLog } = useAuditLog({ limit: 10 });

  const activePlans = plans?.filter(p => p.isActive).length ?? 0;
  const activePromotions = promotions?.filter(p => p.status === "ACTIVE").length ?? 0;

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
