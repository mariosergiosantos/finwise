import { AppLayout } from "@/components/AppLayout";
import { OwnerBadge } from "@/components/OwnerBadge";
import { useDataScope } from "@/hooks/useDataScope";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { DateInput } from "@/components/ui/date-input";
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
import {
  PiggyBank,
  HandCoins,
  ShieldAlert,
  TrendingUp,
  Target,
  Plus,
  Pencil,
  Trash2,
  Archive,
  ArchiveRestore,
  Coins,
  CheckCircle2,
} from "lucide-react";
import { useState } from "react";
import {
  useGoals,
  useGoalsSummary,
  useCreateGoal,
  useUpdateGoal,
  useArchiveGoal,
  useUnarchiveGoal,
  useDeleteGoal,
  useAddContribution,
  GOAL_TYPE_LABELS,
  type Goal,
  type GoalType,
} from "@/hooks/useGoals";
import { useOwnAccounts } from "@/hooks/useAccounts";
import { useFlatCategories } from "@/hooks/useUserCategories";
import { useToast } from "@/hooks/use-toast";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";

const typeIcons: Record<GoalType, React.ElementType> = {
  savings: PiggyBank,
  debt_payoff: HandCoins,
  spending_limit: ShieldAlert,
  income: TrendingUp,
};

const MANUAL_TYPES: GoalType[] = ["savings", "debt_payoff"];
const DERIVED_TYPES: GoalType[] = ["spending_limit", "income"];

function isManualType(type: GoalType) {
  return MANUAL_TYPES.includes(type);
}

const emptyForm = {
  name: "",
  description: "",
  type: "savings" as GoalType,
  targetAmount: "",
  targetDate: "",
  accountId: "",
  categoryId: "",
  sharedWithFamily: false,
};

const emptyContributionForm = {
  amount: "",
  note: "",
  contributedAt: "",
};

function getStatusColor(goal: Goal) {
  if (goal.status === "completed") {
    return { bg: "bg-positive/10", text: "text-positive", bar: "bg-positive", label: "Concluída" };
  }
  if (goal.type === "spending_limit") {
    if (goal.percentage >= 100) return { bg: "bg-negative/10", text: "text-negative", bar: "bg-negative", label: "Estourado" };
    if (goal.percentage >= 80) return { bg: "bg-warning/10", text: "text-warning", bar: "bg-warning", label: "Atenção" };
    return { bg: "bg-positive/10", text: "text-positive", bar: "bg-positive", label: "No limite" };
  }
  if (goal.percentage >= 70) return { bg: "bg-positive/10", text: "text-positive", bar: "bg-positive", label: "Quase lá" };
  return { bg: "bg-primary/10", text: "text-primary", bar: "bg-primary", label: "Em andamento" };
}

export default function Goals() {
  const formatCurrency = useFormatCurrency();
  const { data: goals, isLoading } = useGoals();
  const { data: summary, isLoading: summaryLoading } = useGoalsSummary();
  const { data: accounts = [] } = useOwnAccounts();
  const { data: categories = [] } = useFlatCategories();
  const createGoal = useCreateGoal();
  const updateGoal = useUpdateGoal();
  const archiveGoal = useArchiveGoal();
  const unarchiveGoal = useUnarchiveGoal();
  const deleteGoal = useDeleteGoal();
  const addContribution = useAddContribution();
  const { toast } = useToast();
  const { isReadOnly, canShare } = useDataScope();

  const [showForm, setShowForm] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [formData, setFormData] = useState(emptyForm);

  const [contributingGoal, setContributingGoal] = useState<Goal | null>(null);
  const [contributionForm, setContributionForm] = useState(emptyContributionForm);

  const loading = isLoading || summaryLoading;

  const openCreateForm = () => {
    setEditingGoal(null);
    setFormData(emptyForm);
    setShowForm(true);
  };

  const openEditForm = (goal: Goal) => {
    setEditingGoal(goal);
    setFormData({
      name: goal.name,
      description: goal.description ?? "",
      type: goal.type,
      targetAmount: String(goal.targetAmount).replace(".", ","),
      targetDate: goal.targetDate ?? "",
      accountId: goal.accountId ?? "",
      categoryId: goal.categoryId ?? "",
      sharedWithFamily: goal.sharedWithFamily ?? false,
    });
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (!formData.name.trim() || !formData.targetAmount) {
      toast({ title: "Informe nome e valor da meta", variant: "destructive" });
      return;
    }

    const payload = {
      name: formData.name.trim(),
      description: formData.description.trim() || null,
      type: formData.type,
      targetAmount: parseFloat(formData.targetAmount.replace(",", ".")),
      targetDate: formData.targetDate || null,
      accountId: isManualType(formData.type) ? formData.accountId || null : null,
      categoryId: !isManualType(formData.type) ? formData.categoryId || null : null,
      ...(canShare ? { sharedWithFamily: formData.sharedWithFamily } : {}),
    };

    try {
      if (editingGoal) {
        await updateGoal.mutateAsync({ id: editingGoal.id, ...payload });
        toast({ title: "Meta atualizada!" });
      } else {
        await createGoal.mutateAsync(payload);
        toast({ title: "Meta criada!" });
      }
      setShowForm(false);
    } catch (error: unknown) {
      toast({
        title: editingGoal ? "Erro ao atualizar meta" : "Erro ao criar meta",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  const handleArchiveToggle = async (goal: Goal) => {
    try {
      if (goal.status === "archived") {
        await unarchiveGoal.mutateAsync(goal.id);
        toast({ title: "Meta reativada!" });
      } else {
        await archiveGoal.mutateAsync(goal.id);
        toast({ title: "Meta arquivada!" });
      }
    } catch {
      toast({ title: "Erro ao atualizar meta", variant: "destructive" });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteGoal.mutateAsync(id);
      toast({ title: "Meta excluída!" });
    } catch (error: unknown) {
      toast({
        title: "Erro ao excluir meta",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  const openContributionForm = (goal: Goal) => {
    setContributingGoal(goal);
    setContributionForm(emptyContributionForm);
  };

  const handleAddContribution = async () => {
    if (!contributingGoal || !contributionForm.amount) {
      toast({ title: "Informe o valor do aporte", variant: "destructive" });
      return;
    }

    try {
      await addContribution.mutateAsync({
        goalId: contributingGoal.id,
        amount: parseFloat(contributionForm.amount.replace(",", ".")),
        note: contributionForm.note.trim() || null,
        contributedAt: contributionForm.contributedAt || undefined,
      });
      toast({ title: "Aporte registrado!" });
      setContributingGoal(null);
    } catch (error: unknown) {
      toast({
        title: "Erro ao registrar aporte",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  return (
    <AppLayout title="Metas" subtitle="Defina objetivos financeiros e acompanhe o progresso">
      <div className="space-y-6">
        <Card className="animate-fade-in">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <CardTitle className="text-base font-heading">Metas Ativas</CardTitle>
                <p className="text-xs text-muted-foreground">Total acumulado nas metas em andamento</p>
              </div>
              <Button size="sm" onClick={openCreateForm} className="gap-1">
                <Plus className="h-3 w-3" /> Nova Meta
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-40" />
            ) : (
              <div className="flex items-baseline gap-3">
                <p className="text-2xl font-heading font-bold text-foreground">
                  {formatCurrency(summary?.totalCurrentAmount ?? 0)}
                </p>
                <span className="text-xs text-muted-foreground">
                  {summary?.activeCount ?? 0} ativa(s) · {summary?.completedCount ?? 0} concluída(s)
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <Card key={i}><CardContent className="p-6"><Skeleton className="h-32 w-full" /></CardContent></Card>
            ))
          ) : !goals || goals.length === 0 ? (
            <div className="col-span-full text-center py-8 text-muted-foreground text-sm">
              Nenhuma meta cadastrada. Clique em "Nova Meta" para começar.
            </div>
          ) : (
            goals.map((goal) => {
              const Icon = typeIcons[goal.type] ?? Target;
              const status = getStatusColor(goal);
              const manual = isManualType(goal.type);
              const readOnly = isReadOnly(goal.userId);

              return (
                <Card key={goal.id} className={`animate-fade-in ${goal.status === "archived" ? "opacity-60" : ""}`}>
                  <CardContent className="p-6">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${status.bg}`}>
                          <Icon className={`h-5 w-5 ${status.text}`} />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-foreground">{goal.name}</h3>
                          <div className="flex items-center gap-1 flex-wrap">
                            <Badge variant="secondary" className="text-xs">{GOAL_TYPE_LABELS[goal.type]}</Badge>
                            <Badge variant="secondary" className={`text-xs ${status.text}`}>{status.label}</Badge>
                            {goal.status === "archived" && <Badge variant="outline" className="text-xs">Arquivada</Badge>}
                            {canShare && !readOnly && goal.sharedWithFamily && (
                              <Badge variant="outline" className="text-xs">Compartilhada</Badge>
                            )}
                            <OwnerBadge userId={goal.userId} />
                          </div>
                        </div>
                      </div>
                      {!readOnly && <div className="flex gap-1">
                        {manual && goal.status === "active" && (
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-primary" onClick={() => openContributionForm(goal)}>
                            <Coins className="h-3 w-3" />
                          </Button>
                        )}
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-primary" onClick={() => openEditForm(goal)}>
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-primary"
                          onClick={() => handleArchiveToggle(goal)}
                        >
                          {goal.status === "archived" ? <ArchiveRestore className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-negative">
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Excluir Meta</AlertDialogTitle>
                              <AlertDialogDescription>
                                Tem certeza que deseja excluir <strong>{goal.name}</strong>? Os aportes registrados
                                nesta meta também serão excluídos. Esta ação não pode ser desfeita.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction
                                className="bg-negative hover:bg-negative/90"
                                onClick={() => handleDelete(goal.id)}
                              >
                                Excluir
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>}
                    </div>

                    <div className="flex justify-between items-baseline mb-2">
                      <span className="text-2xl font-heading font-bold text-foreground">{formatCurrency(goal.currentAmount)}</span>
                      <span className="text-xs text-muted-foreground">de {formatCurrency(goal.targetAmount)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-secondary overflow-hidden mb-2">
                      <div className={`h-full rounded-full transition-all duration-700 ${status.bar}`} style={{ width: `${Math.min(Math.max(goal.percentage, 0), 100)}%` }} />
                    </div>
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-muted-foreground">
                        {goal.status === "completed"
                          ? "Meta concluída"
                          : goal.daysRemaining !== null
                            ? goal.isOverdue
                              ? `Prazo vencido há ${Math.abs(goal.daysRemaining)} dia(s)`
                              : `${goal.daysRemaining} dia(s) restante(s)`
                            : "Sem prazo definido"}
                      </p>
                      {goal.status === "completed" && <CheckCircle2 className="h-4 w-4 text-positive" />}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>

      <Sheet open={showForm} onOpenChange={setShowForm}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle className="font-heading">{editingGoal ? "Editar Meta" : "Nova Meta"}</SheetTitle>
            <SheetDescription>
              {editingGoal ? "Atualize os dados da meta" : "Defina um objetivo financeiro com prazo"}
            </SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <div>
              <Label>Nome</Label>
              <Input
                className="mt-1"
                placeholder="Ex.: Reserva de emergência"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>
            <div>
              <Label>Tipo</Label>
              <Select value={formData.type} onValueChange={(value: GoalType) => setFormData({ ...formData, type: value })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(GOAL_TYPE_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Valor Alvo (R$)</Label>
              <Input
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                className="mt-1"
                value={formData.targetAmount}
                onChange={(e) => setFormData({ ...formData, targetAmount: e.target.value })}
              />
            </div>
            <div>
              <Label>Prazo (opcional)</Label>
              <DateInput
                className="mt-1"
                value={formData.targetDate}
                onChange={(e) => setFormData({ ...formData, targetDate: e.target.value })}
              />
            </div>
            {isManualType(formData.type) ? (
              <div>
                <Label>Conta vinculada (opcional)</Label>
                <Select value={formData.accountId || "none"} onValueChange={(value) => setFormData({ ...formData, accountId: value === "none" ? "" : value })}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Nenhuma" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhuma</SelectItem>
                    {accounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>{account.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div>
                <Label>Categoria</Label>
                <Select value={formData.categoryId} onValueChange={(value) => setFormData({ ...formData, categoryId: value })}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label>Descrição (opcional)</Label>
              <Textarea
                className="mt-1"
                placeholder="Detalhes sobre esta meta"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              />
            </div>
            {canShare && (
              <div className="flex items-start gap-3 rounded-lg border p-3">
                <Switch
                  id="goal-shared"
                  checked={formData.sharedWithFamily}
                  onCheckedChange={(checked) => setFormData({ ...formData, sharedWithFamily: checked })}
                />
                <div>
                  <Label htmlFor="goal-shared">Compartilhar com a família</Label>
                  <p className="text-xs text-muted-foreground">
                    O grupo passa a acompanhar o progresso desta meta (somente leitura). O saldo da conta
                    vinculada só aparece se a conta também for compartilhada.
                  </p>
                </div>
              </div>
            )}
            <Button
              className="w-full mt-4"
              onClick={handleSubmit}
              disabled={createGoal.isPending || updateGoal.isPending}
            >
              {createGoal.isPending || updateGoal.isPending
                ? "Salvando..."
                : editingGoal ? "Salvar Alterações" : "Criar Meta"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={!!contributingGoal} onOpenChange={(open) => !open && setContributingGoal(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle className="font-heading">Novo Aporte</SheetTitle>
            <SheetDescription>
              {contributingGoal ? `Registrar aporte em "${contributingGoal.name}"` : ""}
            </SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <div>
              <Label>Valor (R$)</Label>
              <Input
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                className="mt-1"
                value={contributionForm.amount}
                onChange={(e) => setContributionForm({ ...contributionForm, amount: e.target.value })}
              />
            </div>
            <div>
              <Label>Data (opcional)</Label>
              <DateInput
                className="mt-1"
                value={contributionForm.contributedAt}
                onChange={(e) => setContributionForm({ ...contributionForm, contributedAt: e.target.value })}
              />
            </div>
            <div>
              <Label>Observação (opcional)</Label>
              <Input
                className="mt-1"
                placeholder="Ex.: 13º salário"
                value={contributionForm.note}
                onChange={(e) => setContributionForm({ ...contributionForm, note: e.target.value })}
              />
            </div>
            <Button
              className="w-full mt-4"
              onClick={handleAddContribution}
              disabled={addContribution.isPending}
            >
              {addContribution.isPending ? "Salvando..." : "Registrar Aporte"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </AppLayout>
  );
}
