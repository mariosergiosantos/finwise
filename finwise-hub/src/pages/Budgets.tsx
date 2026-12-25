import { AppLayout } from "@/components/AppLayout";
import { OwnerBadge } from "@/components/OwnerBadge";
import { Switch } from "@/components/ui/switch";
import { useDataScope } from "@/hooks/useDataScope";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat, StatRow } from "@/components/data/Stat";
import { allBudgetsWithinLimit } from "@/lib/budget-status";
import { EmptyState } from "@/components/data/EmptyState";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { MonthNavigator } from "@/components/data/MonthNavigator";
import { usePeriod } from "@/hooks/usePeriod";
import { currentPeriod, isSamePeriod, periodLabel } from "@/lib/period";
import { transactionsPath } from "@/lib/transaction-filters";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormDialog } from "@/components/ui/form-dialog";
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
import { UtensilsCrossed, Home, Car, Gamepad2, Heart, GraduationCap, Zap, Pencil, Check, Plus, Trash2, CheckCircle2 } from "lucide-react";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { useState } from "react";
import { useBudgets, useBudgetSpending, useUpsertBudget, useDeleteBudget } from "@/hooks/useBudgets";
import { useFlatCategories } from "@/hooks/useUserCategories";
import { useToast } from "@/hooks/use-toast";
import { parseCurrencyInput } from "@/lib/utils";
import { usePlanLimitToast } from "@/hooks/usePlanLimitToast";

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
  // Período compartilhado com as outras telas. O backend guarda o histórico (cada limite vale do mês
  // dele em diante); fora do mês atual a tela é só consulta, porque criar/editar vale "a partir de agora".
  const { period, setPeriod } = usePeriod();
  const isCurrentMonth = isSamePeriod(period, currentPeriod());
  const { data: dbBudgets, isLoading, isError: budgetsError, refetch: refetchBudgets } = useBudgets(period.month, period.year);
  const { data: spending, isError: spendingError, refetch: refetchSpending } = useBudgetSpending(period.month, period.year);
  // Falhar ao carregar não é "nenhum orçamento": a tela diz isso e deixa tentar de novo.
  const loadFailed = budgetsError || spendingError;
  const retryLoad = () => {
    if (budgetsError) refetchBudgets();
    if (spendingError) refetchSpending();
  };
  const upsertBudget = useUpsertBudget();
  const deleteBudget = useDeleteBudget();
  const { data: categories = [] } = useFlatCategories();
  const { toast } = useToast();
  const showPlanLimit = usePlanLimitToast();
  const { scope, isReadOnly, canShare } = useDataScope();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLimit, setEditLimit] = useState('');
  const [editShared, setEditShared] = useState(false);
  const [newShared, setNewShared] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newLimit, setNewLimit] = useState('');

  const loading = isLoading;
  // O gasto do orçamento é somado pela categoria-raiz: só raízes servem, e as que já têm orçamento
  // ficam de fora (criar de novo só sobrescreveria o limite, dizendo "criado").
  const budgetedCategoryIds = new Set((dbBudgets ?? []).map(b => b.categoryId));
  const availableCategories = categories.filter(c => !c.parentId && !budgetedCategoryIds.has(c.id));

  const daysInMonth = new Date(period.year, period.month, 0).getDate();
  // Mês já fechado: o "andamento" é o mês inteiro.
  const dayOfMonth = isCurrentMonth ? now.getDate() : daysInMonth;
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
      readOnly: !isCurrentMonth || isReadOnly(b.userId),
    });
  }

  const totalBudgeted = budgetItems.reduce((s, b) => s + b.limit, 0);
  const totalSpent = budgetItems.reduce((s, b) => s + b.spent, 0);
  const budgetsHealthy = allBudgetsWithinLimit(budgetItems);

  const handleSaveEdit = async (_budgetId: string, categoryId: string) => {
    if (!editLimit) { setEditingId(null); return; }
    const parsedLimit = parseCurrencyInput(editLimit);
    if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
      toast({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
      return;
    }
    try {
      await upsertBudget.mutateAsync({
        categoryId,
        monthlyLimit: parsedLimit,
        month: null,
        year: null,
        ...(canShare ? { sharedWithFamily: editShared } : {}),
      });
      toast({ title: "Orçamento atualizado!" });
    } catch (error: unknown) {
      if (!showPlanLimit(error)) toast({ title: "Erro ao atualizar", variant: "destructive" });
    }
    setEditingId(null);
  };

  const handleCreateBudget = async () => {
    if (!newCategoryId || !newLimit) {
      toast({ title: "Preencha todos os campos", variant: "destructive" });
      return;
    }
    const parsedLimit = parseCurrencyInput(newLimit);
    if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
      toast({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
      return;
    }
    try {
      await upsertBudget.mutateAsync({
        categoryId: newCategoryId,
        monthlyLimit: parsedLimit,
        month: null,
        year: null,
        ...(canShare ? { sharedWithFamily: newShared } : {}),
      });
      toast({ title: "Orçamento criado!" });
      setNewCategoryId(''); setNewLimit(''); setNewShared(false);
      setShowNew(false);
    } catch (error: unknown) {
      if (!showPlanLimit(error)) toast({ title: "Erro ao criar orçamento", variant: "destructive" });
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <MonthNavigator period={period} onChange={setPeriod} />
          {!isCurrentMonth && (
            <p role="note" className="text-xs text-muted-foreground">
              Limites que valiam em {periodLabel(period)}, somente consulta. Para criar ou editar, volte ao mês atual.
            </p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Compras no cartão contam no mês da fatura, não no da compra.</p>
        <section aria-label="Resumo do mês" className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <Stat
              size="hero"
              label="Gasto no mês"
              value={formatCurrency(totalSpent)}
              hint={
                <>
                  de {formatCurrency(totalBudgeted)} orçados
                  {budgetsHealthy && (
                    <span className="mt-1 flex items-center gap-1.5 text-positive">
                      <CheckCircle2 aria-hidden className="h-4 w-4 shrink-0" /> Todos os orçamentos dentro do limite
                    </span>
                  )}
                </>
              }
              loading={loading}
            />
            {isCurrentMonth && (
              <Button onClick={() => setShowNew(true)} className="gap-2">
                <Plus className="h-4 w-4" /> Novo Orçamento
              </Button>
            )}
          </div>

          <StatRow className="border-t pt-5">
            <Stat
              label="Gasto diário médio"
              value={formatCurrency(dayOfMonth > 0 ? totalSpent / dayOfMonth : 0)}
              loading={loading}
            />
            <Stat
              label="Andamento do mês"
              value={`Dia ${dayOfMonth} de ${daysInMonth}`}
              hint={
                <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-muted" role="presentation">
                  <span className="block h-full rounded-full bg-muted-foreground/50 transition-[width] duration-300 ease-out" style={{ width: `${dailyProgress}%` }} />
                </span>
              }
              loading={loading}
            />
          </StatRow>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <Card key={i}><CardContent className="p-5"><Skeleton className="h-32 w-full" /></CardContent></Card>
            ))
          ) : loadFailed ? (
            <QueryErrorState
              className="col-span-full"
              title="Não foi possível carregar os orçamentos"
              onRetry={retryLoad}
            />
          ) : budgetItems.length === 0 ? (
            <EmptyState
              className="col-span-full"
              title="Nenhum orçamento definido"
              description='Clique em "Novo Orçamento" para começar.'
            />
          ) : (
            budgetItems.map(budget => {
              const Icon = getIconForCategory(budget.category);
              const percentage = budget.limit > 0 ? Math.round((budget.spent / budget.limit) * 100) : 0;
              // O estado só ganha cor (e selo) quando pede atenção; dentro do limite fica neutro.
              const getStatusColor = () => {
                if (percentage >= 100) return { variant: 'negative' as const, bar: 'bg-negative', label: 'Estourado' };
                if (percentage >= 80) return { variant: 'warning' as const, bar: 'bg-warning', label: 'Atenção' };
                return { variant: null, bar: 'bg-primary', label: 'No limite' };
              };
              const status = getStatusColor();
              const remaining = budget.limit - budget.spent;

              return (
                <Card key={budget.id}>
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <Icon className="h-5 w-5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
                        <div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h3 className="text-sm font-medium text-foreground">
                            <Link to={transactionsPath({ category: budget.categoryId, type: 'expense' }, period)} className="hover:underline">{budget.category}</Link>
                          </h3>
                            {status.variant && <Badge variant={status.variant}>{status.label}</Badge>}
                            {budget.ownerIds.length > 1
                              ? <Badge variant="neutral">Família</Badge>
                              : <OwnerBadge userId={budget.ownerIds[0]} />}
                          </div>
                        </div>
                      </div>
                      {budget.readOnly ? null : editingId === budget.id ? (
                        <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Salvar limite de ${budget.category}`} onClick={() => handleSaveEdit(budget.id, budget.categoryId)}>
                          <Check className="h-3 w-3 text-positive" />
                        </Button>
                      ) : (
                        <div className="flex gap-1">
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-primary" aria-label={`Editar orçamento de ${budget.category}`} onClick={() => { setEditingId(budget.id); setEditLimit(String(budget.limit).replace('.', ',')); setEditShared(budget.sharedWithFamily); }}>
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-negative" aria-label={`Excluir orçamento de ${budget.category}`}>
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
                          <span className="num text-xl font-semibold tracking-tight text-foreground">{formatCurrency(budget.spent)}</span>
                          <span className="num text-xs text-muted-foreground">de {formatCurrency(budget.limit)}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden mb-2">
                          <div className={`h-full rounded-full transition-[width] duration-300 ease-out ${status.bar}`} style={{ width: `${Math.min(percentage, 100)}%` }} />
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

      <FormDialog
        open={showNew}
        onOpenChange={setShowNew}
        title="Novo Orçamento"
        description="Defina um limite para uma categoria"
        onSubmit={handleCreateBudget}
        submitLabel="Criar Orçamento"
        submitting={upsertBudget.isPending}
      >
            <div>
              <Label>Categoria</Label>
              <Select value={newCategoryId} onValueChange={setNewCategoryId}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {availableCategories.length === 0 && (
                    <SelectItem value="__none__" disabled>Todas as categorias já têm orçamento</SelectItem>
                  )}
                  {availableCategories.map(c => (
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
      </FormDialog>
    </AppLayout>
  );
}
