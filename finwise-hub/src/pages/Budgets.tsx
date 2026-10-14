import { AppLayout } from "@/components/AppLayout";
import { OwnerBadge } from "@/components/OwnerBadge";
import { Switch } from "@/components/ui/switch";
import { useDataScope } from "@/hooks/useDataScope";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { UtensilsCrossed, Home, Car, Gamepad2, Heart, GraduationCap, Zap, Pencil, Check, Plus, Trash2 } from "lucide-react";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { useState } from "react";
import { useBudgets, useBudgetSpending, useUpsertBudget, useDeleteBudget } from "@/hooks/useBudgets";
import { useFlatCategories } from "@/hooks/useUserCategories";
import { useToast } from "@/hooks/use-toast";

const iconMap: Record<string, React.ElementType> = {
  UtensilsCrossed, Home, Car, Gamepad2, Heart, GraduationCap, Zap,
  Alimentação: UtensilsCrossed, Moradia: Home, Transporte: Car,
  Entretenimento: Gamepad2, Saúde: Heart, Educação: GraduationCap, Utilidades: Zap,
};

function getIconForCategory(category: string) {
  return iconMap[category] || Zap;
}

export default function Budgets() {
  const formatCurrency = useFormatCurrency();
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  const { data: dbBudgets, isLoading } = useBudgets();
  const { data: spending } = useBudgetSpending();
  const upsertBudget = useUpsertBudget();
  const deleteBudget = useDeleteBudget();
  const { data: categories = [] } = useFlatCategories();
  const { toast } = useToast();
  const { scope, isReadOnly, canShare } = useDataScope();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLimit, setEditLimit] = useState('');
  const [editShared, setEditShared] = useState(false);
  const [newShared, setNewShared] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newLimit, setNewLimit] = useState('');

  const loading = isLoading;

  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(currentYear, currentMonth, 0).getDate();
  const dailyProgress = (dayOfMonth / daysInMonth) * 100;

  interface BudgetDisplay {
    id: string;
    categoryId: string;
    category: string;
    limit: number;
    spent: number;
    ownerIds: string[];
    sharedWithFamily: boolean;
    readOnly: boolean;
  }

  // Na visão conjunta o gasto por categoria já soma a família: orçamentos da mesma
  // categoria (de membros diferentes) viram um card só, com os limites somados. Agrupa
  // pelo nome — o gasto vem por nome e categorias personalizadas têm ids por usuário.
  const budgetItems: BudgetDisplay[] = [];
  for (const b of dbBudgets || []) {
    const existing = scope !== 'self' ? budgetItems.find(item => item.category === b.category) : undefined;
    if (existing) {
      existing.limit += Number(b.monthlyLimit);
      existing.ownerIds.push(b.userId ?? '');
      existing.readOnly = true;
      continue;
    }
    budgetItems.push({
      id: b.id,
      categoryId: b.categoryId,
      category: b.category,
      limit: Number(b.monthlyLimit),
      spent: spending?.[b.category] ?? 0,
      ownerIds: [b.userId ?? ''],
      sharedWithFamily: b.sharedWithFamily ?? false,
      readOnly: isReadOnly(b.userId),
    });
  }

  const totalBudgeted = budgetItems.reduce((s, b) => s + b.limit, 0);
  const totalSpent = budgetItems.reduce((s, b) => s + b.spent, 0);

  const handleSaveEdit = async (_budgetId: string, categoryId: string) => {
    if (!editLimit) { setEditingId(null); return; }
    try {
      await upsertBudget.mutateAsync({
        categoryId,
        monthlyLimit: parseFloat(editLimit.replace(',', '.')),
        month: null,
        year: null,
        ...(canShare ? { sharedWithFamily: editShared } : {}),
      });
      toast({ title: "Orçamento atualizado!" });
    } catch {
      toast({ title: "Erro ao atualizar", variant: "destructive" });
    }
    setEditingId(null);
  };

  const handleCreateBudget = async () => {
    if (!newCategoryId || !newLimit) {
      toast({ title: "Preencha todos os campos", variant: "destructive" });
      return;
    }
    try {
      await upsertBudget.mutateAsync({
        categoryId: newCategoryId,
        monthlyLimit: parseFloat(newLimit.replace(',', '.')),
        month: null,
        year: null,
        ...(canShare ? { sharedWithFamily: newShared } : {}),
      });
      toast({ title: "Orçamento criado!" });
      setNewCategoryId(''); setNewLimit(''); setNewShared(false);
      setShowNew(false);
    } catch {
      toast({ title: "Erro ao criar orçamento", variant: "destructive" });
    }
  };

  const handleDeleteBudget = async (id: string) => {
    try {
      await deleteBudget.mutateAsync(id);
      toast({ title: "Orçamento excluído!" });
    } catch {
      toast({ title: "Erro ao excluir orçamento", variant: "destructive" });
    }
  };

  return (
    <AppLayout title="Orçamentos" subtitle="Defina e acompanhe seus limites por categoria">
      <div className="space-y-6">
        <Card className="animate-fade-in">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-heading">Burn Rate Diário</CardTitle>
                <p className="text-xs text-muted-foreground">Dia {dayOfMonth} de {daysInMonth} — {dailyProgress.toFixed(0)}% do mês</p>
              </div>
              <Button size="sm" onClick={() => setShowNew(true)} className="gap-1">
                <Plus className="h-3 w-3" /> Novo Orçamento
              </Button>
            </div>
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
                    <p className="text-lg font-heading font-bold text-foreground">{formatCurrency(totalBudgeted)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Total Gasto</p>
                    <p className="text-lg font-heading font-bold text-negative">{formatCurrency(totalSpent)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Gasto Diário Real</p>
                    <p className="text-lg font-heading font-bold text-warning">{formatCurrency(dayOfMonth > 0 ? totalSpent / dayOfMonth : 0)}</p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <Card key={i}><CardContent className="p-6"><Skeleton className="h-32 w-full" /></CardContent></Card>
            ))
          ) : budgetItems.length === 0 ? (
            <div className="col-span-full text-center py-8 text-muted-foreground text-sm">
              Nenhum orçamento definido. Clique em "Novo Orçamento" para começar.
            </div>
          ) : (
            budgetItems.map(budget => {
              const Icon = getIconForCategory(budget.category);
              const percentage = budget.limit > 0 ? Math.round((budget.spent / budget.limit) * 100) : 0;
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
                          <div className="flex items-center gap-1 flex-wrap">
                            <Badge variant="secondary" className={`text-xs ${status.text}`}>{status.label}</Badge>
                            {budget.ownerIds.length > 1
                              ? <Badge variant="secondary" className="text-[10px] font-normal">Família</Badge>
                              : <OwnerBadge userId={budget.ownerIds[0]} />}
                          </div>
                        </div>
                      </div>
                      {budget.readOnly ? null : editingId === budget.id ? (
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleSaveEdit(budget.id, budget.categoryId)}>
                          <Check className="h-3 w-3 text-positive" />
                        </Button>
                      ) : (
                        <div className="flex gap-1">
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-primary" onClick={() => { setEditingId(budget.id); setEditLimit(String(budget.limit).replace('.', ',')); setEditShared(budget.sharedWithFamily); }}>
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-negative">
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Excluir Orçamento</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Tem certeza que deseja excluir o orçamento de <strong>{budget.category}</strong>? Esta ação não pode ser desfeita.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction
                                  className="bg-negative hover:bg-negative/90"
                                  onClick={() => handleDeleteBudget(budget.id)}
                                >
                                  Excluir
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      )}
                    </div>

                    {editingId === budget.id ? (
                      <div className="space-y-2">
                        <Label className="text-xs">Limite Mensal (R$)</Label>
                        <Input type="text" inputMode="decimal" value={editLimit} onChange={e => setEditLimit(e.target.value)} className="h-8 text-sm" />
                        {canShare && (
                          <div className="flex items-center gap-2 pt-1">
                            <Switch id={`budget-shared-${budget.id}`} checked={editShared} onCheckedChange={setEditShared} />
                            <Label htmlFor={`budget-shared-${budget.id}`} className="text-xs">Compartilhar com a família</Label>
                          </div>
                        )}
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

      <Sheet open={showNew} onOpenChange={setShowNew}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle className="font-heading">Novo Orçamento</SheetTitle>
            <SheetDescription>Defina um limite para uma categoria</SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <div>
              <Label>Categoria</Label>
              <Select value={newCategoryId} onValueChange={setNewCategoryId}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {categories.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Limite Mensal (R$)</Label>
              <Input type="text" inputMode="decimal" placeholder="0,00" className="mt-1" value={newLimit} onChange={e => setNewLimit(e.target.value)} />
            </div>
            {canShare && (
              <div className="flex items-start gap-3 rounded-lg border p-3">
                <Switch id="budget-shared-new" checked={newShared} onCheckedChange={setNewShared} />
                <div>
                  <Label htmlFor="budget-shared-new">Compartilhar com a família</Label>
                  <p className="text-xs text-muted-foreground">O grupo passa a ver este orçamento (somente leitura).</p>
                </div>
              </div>
            )}
            <Button className="w-full mt-4" onClick={handleCreateBudget} disabled={upsertBudget.isPending}>
              {upsertBudget.isPending ? 'Salvando...' : 'Criar Orçamento'}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </AppLayout>
  );
}
