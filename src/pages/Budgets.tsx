import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { UtensilsCrossed, Home, Car, Gamepad2, Heart, GraduationCap, Zap, Pencil, Check } from "lucide-react";
import { budgets, formatCurrency } from "@/lib/mock-data";
import { useState, useEffect } from "react";

const iconMap: Record<string, React.ElementType> = {
  UtensilsCrossed, Home, Car, Gamepad2, Heart, GraduationCap, Zap,
};

export default function Budgets() {
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 800);
    return () => clearTimeout(t);
  }, []);

  const dayOfMonth = 3;
  const daysInMonth = 30;
  const dailyProgress = (dayOfMonth / daysInMonth) * 100;

  return (
    <AppLayout title="Orçamentos" subtitle="Defina e acompanhe seus limites mensais">
      <div className="space-y-6">
        {/* Burn Rate Overview */}
        <Card className="animate-fade-in">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-heading">Burn Rate Diário</CardTitle>
            <p className="text-xs text-muted-foreground">Dia {dayOfMonth} de {daysInMonth} — {dailyProgress.toFixed(0)}% do mês</p>
          </CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-4 w-full" /> : (
              <div className="space-y-3">
                <div className="h-3 rounded-full bg-secondary overflow-hidden">
                  <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${dailyProgress}%` }} />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <p className="text-xs text-muted-foreground">Total Orçado</p>
                    <p className="text-lg font-heading font-bold text-foreground">{formatCurrency(budgets.reduce((s, b) => s + b.limit, 0))}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Total Gasto</p>
                    <p className="text-lg font-heading font-bold text-negative">{formatCurrency(budgets.reduce((s, b) => s + b.spent, 0))}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Orçamento Diário Ideal</p>
                    <p className="text-lg font-heading font-bold text-foreground">{formatCurrency(budgets.reduce((s, b) => s + b.limit, 0) / daysInMonth)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Gasto Diário Real</p>
                    <p className="text-lg font-heading font-bold text-warning">{formatCurrency(budgets.reduce((s, b) => s + b.spent, 0) / dayOfMonth)}</p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Budget Categories */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <Card key={i}><CardContent className="p-6"><Skeleton className="h-32 w-full" /></CardContent></Card>
            ))
          ) : (
            budgets.map(budget => {
              const Icon = iconMap[budget.icon] || Zap;
              const percentage = Math.round((budget.spent / budget.limit) * 100);
              const getStatusColor = () => {
                if (percentage >= 100) return { bg: 'bg-negative/10', text: 'text-negative', bar: 'bg-negative', label: 'Estourado' };
                if (percentage >= 80) return { bg: 'bg-warning/10', text: 'text-warning', bar: 'bg-warning', label: 'Atenção' };
                return { bg: 'bg-positive/10', text: 'text-positive', bar: 'bg-positive', label: 'No limite' };
              };
              const status = getStatusColor();
              const remaining = budget.limit - budget.spent;

              return (
                <Card key={budget.id} className="animate-fade-in">
                  <CardContent className="p-6">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${status.bg}`}>
                          <Icon className={`h-5 w-5 ${status.text}`} />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-foreground">{budget.category}</h3>
                          <Badge variant="secondary" className={`text-xs ${status.text}`}>{status.label}</Badge>
                        </div>
                      </div>
                      {editingId === budget.id ? (
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditingId(null)}>
                          <Check className="h-3 w-3" />
                        </Button>
                      ) : (
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditingId(budget.id)}>
                          <Pencil className="h-3 w-3" />
                        </Button>
                      )}
                    </div>

                    {editingId === budget.id ? (
                      <div className="space-y-2">
                        <Label className="text-xs">Limite Mensal (R$)</Label>
                        <Input type="number" defaultValue={budget.limit} className="h-8 text-sm" />
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between items-baseline mb-2">
                          <span className="text-2xl font-heading font-bold text-foreground">{formatCurrency(budget.spent)}</span>
                          <span className="text-xs text-muted-foreground">de {formatCurrency(budget.limit)}</span>
                        </div>
                        <div className="h-2 rounded-full bg-secondary overflow-hidden mb-2">
                          <div className={`h-full rounded-full transition-all duration-700 ${status.bar}`} style={{ width: `${Math.min(percentage, 100)}%` }} />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {remaining >= 0 ? `Restam ${formatCurrency(remaining)}` : `Excedido em ${formatCurrency(Math.abs(remaining))}`}
                        </p>
                      </>
                    )}
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>
    </AppLayout>
  );
}
