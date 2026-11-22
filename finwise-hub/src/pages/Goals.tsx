import { AppLayout } from "@/components/AppLayout";
import { OwnerBadge } from "@/components/OwnerBadge";
import { useDataScope } from "@/hooks/useDataScope";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { GoalContributionsDialog } from "@/components/goals/GoalContributionsDialog";
import { CompleteGoalDialog } from "@/components/goals/CompleteGoalDialog";
import { Stat } from "@/components/data/Stat";
import { EmptyState } from "@/components/data/EmptyState";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormDialog } from "@/components/ui/form-dialog";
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
  History,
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
import { accountOptionLabel, useOwnAccounts } from "@/hooks/useAccounts";
import { useFlatCategories } from "@/hooks/useUserCategories";
import { useToast } from "@/hooks/use-toast";
import { parseCurrencyInput } from "@/lib/utils";
import { usePlanLimitToast } from "@/hooks/usePlanLimitToast";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";

const typeIcons: Record<GoalType, React.ElementType> = {
  savings: PiggyBank,
  debt_payoff: HandCoins,
  spending_limit: ShieldAlert,
  income: TrendingUp,
};

const MANUAL_TYPES: GoalType[] = ["savings", "debt_payoff"];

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
  // "" = não movimenta nenhuma conta (dinheiro que já estava guardado).
  fromAccountId: "",
};

// O estado só ganha selo colorido quando diz algo além do esperado: o caso comum
// ("em andamento" / "no limite") fica sem selo e com a barra na cor do acento.
function getStatusColor(goal: Goal) {
  if (goal.status === "completed") {
    return { variant: "positive" as const, bar: "bg-positive", label: "Concluída" };
  }
  if (goal.type === "spending_limit") {
    if (goal.percentage >= 100) return { variant: "negative" as const, bar: "bg-negative", label: "Estourado" };
    if (goal.percentage >= 80) return { variant: "warning" as const, bar: "bg-warning", label: "Atenção" };
    return { variant: null, bar: "bg-primary", label: "No limite" };
  }
  if (goal.percentage >= 70) return { variant: "positive" as const, bar: "bg-positive", label: "Quase lá" };
  return { variant: null, bar: "bg-primary", label: "Em andamento" };
}

export default function Goals() {
  const formatCurrency = useFormatCurrency();
  const { data: goals, isLoading, isError: goalsError, refetch: refetchGoals } = useGoals();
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
  const showPlanLimit = usePlanLimitToast();
  const { isReadOnly, canShare } = useDataScope();

  const [showForm, setShowForm] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [formData, setFormData] = useState(emptyForm);

  // Os diálogos de histórico e de concluir só existem (e só chamam a API) enquanto estão abertos.
  const [viewingGoal, setViewingGoal] = useState<Goal | null>(null);
  const [completingGoal, setCompletingGoal] = useState<Goal | null>(null);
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
      // A API devolve o DateTime completo ("2026-12-31T00:00:00.000Z"); o campo de data trabalha com AAAA-MM-DD.
      targetDate: goal.targetDate?.slice(0, 10) ?? "",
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
    const parsedTarget = parseCurrencyInput(formData.targetAmount);
    if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
      toast({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
      return;
    }

    const payload = {
      name: formData.name.trim(),
      description: formData.description.trim() || null,
      type: formData.type,
      targetAmount: parsedTarget,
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
      if (showPlanLimit(error)) return;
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
    } catch (error: unknown) {
      if (!showPlanLimit(error)) toast({ title: "Erro ao atualizar meta", variant: "destructive" });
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
    const parsedContribution = parseCurrencyInput(contributionForm.amount);
    if (!Number.isFinite(parsedContribution) || parsedContribution <= 0) {
      toast({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
      return;
    }

    try {
      await addContribution.mutateAsync({
        goalId: contributingGoal.id,
        amount: parsedContribution,
        note: contributionForm.note.trim() || null,
        contributedAt: contributionForm.contributedAt || undefined,
        fromAccountId: contributionForm.fromAccountId || null,
      });
      toast({
        title: "Aporte registrado!",
        ...(contributionForm.fromAccountId ? { description: "O dinheiro saiu da conta escolhida e o saldo foi atualizado." } : {}),
      });
      setContributingGoal(null);
    } catch (error: unknown) {
      toast({
        title: "Erro ao registrar aporte",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  // Contas que podem ser a origem do aporte: da pessoa, sem a conta da meta, sem as conectadas ao banco (o
  // saldo delas vem do banco, o app não move) e sem o caixa da corretora (esse dinheiro já entrou no Futuro
  // da Análise quando foi transferido para ela; o aporte do investimento é que sai do caixa).
  const originAccounts = accounts.filter(
    (account) =>
      account.id !== contributingGoal?.accountId && account.source !== "open_finance" && account.type !== "investment",
  );
  const linkedAccountName = (() => {
    const linked = accounts.find((account) => account.id === contributingGoal?.accountId);
    return linked ? accountOptionLabel(linked) : undefined;
  })();
  const originHint = !contributionForm.fromAccountId
    ? "Só soma no progresso da meta; nenhuma conta é alterada."
    : linkedAccountName
      ? `Vira uma transferência para ${linkedAccountName}: os dois saldos são atualizados e não conta como gasto.`
      : "Sai da conta como reserva: o saldo diminui, mas não conta como gasto do mês.";

  return (
    <AppLayout title="Metas" subtitle="Defina objetivos financeiros e acompanhe o progresso">
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <Stat
            size="hero"
            label="Acumulado nas metas ativas"
            value={formatCurrency(summary?.totalCurrentAmount ?? 0)}
            hint={`${summary?.activeCount ?? 0} ativa(s) · ${summary?.completedCount ?? 0} concluída(s)`}
            loading={loading}
          />
          <Button onClick={openCreateForm} className="gap-2">
            <Plus className="h-4 w-4" /> Nova Meta
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <Card key={i}><CardContent className="p-5"><Skeleton className="h-32 w-full" /></CardContent></Card>
            ))
          ) : goalsError ? (
            <QueryErrorState className="col-span-full" title="Não foi possível carregar as metas" onRetry={() => refetchGoals()} />
          ) : !goals || goals.length === 0 ? (
            <EmptyState
              className="col-span-full"
              title="Nenhuma meta cadastrada"
              description='Clique em "Nova Meta" para começar.'
            />
          ) : (
            goals.map((goal) => {
              const Icon = typeIcons[goal.type] ?? Target;
              const status = getStatusColor(goal);
              const manual = isManualType(goal.type);
              const readOnly = isReadOnly(goal.userId);
              // Os aportes só existem em meta manual; ver o histórico vale também para a meta de outro membro.
              const historyButton = manual ? (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-muted-foreground hover:text-primary"
                  aria-label={`Ver aportes de ${goal.name}`}
                  title="Ver aportes"
                  onClick={() => setViewingGoal(goal)}
                >
                  <History className="h-3 w-3" />
                </Button>
              ) : null;

              return (
                <Card key={goal.id} className={goal.status === "archived" ? "opacity-60" : ""}>
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <Icon className="h-5 w-5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
                        <div>
                          <h3 className="text-sm font-medium text-foreground">{goal.name}</h3>
                          <div className="flex items-center gap-1 flex-wrap">
                            <Badge variant="neutral">{GOAL_TYPE_LABELS[goal.type]}</Badge>
                            {status.variant && <Badge variant={status.variant}>{status.label}</Badge>}
                            {goal.status === "archived" && <Badge variant="neutral">Arquivada</Badge>}
                            {canShare && !readOnly && goal.sharedWithFamily && (
                              <Badge variant="neutral">Compartilhada</Badge>
                            )}
                            <OwnerBadge userId={goal.userId} />
                          </div>
                        </div>
                      </div>
                      {readOnly ? historyButton : <div className="flex gap-1">
                        {historyButton}
                        {manual && goal.status === "active" && (
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-primary" aria-label={`Registrar aporte em ${goal.name}`} title="Registrar aporte" onClick={() => openContributionForm(goal)}>
                            <Coins className="h-3 w-3" />
                          </Button>
                        )}
                        {manual && goal.status === "active" && (
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-primary" aria-label={`Concluir meta ${goal.name}`} title="Concluir meta" onClick={() => setCompletingGoal(goal)}>
                            <CheckCircle2 className="h-3 w-3" />
                          </Button>
                        )}
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-primary" aria-label={`Editar meta ${goal.name}`} onClick={() => openEditForm(goal)}>
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-primary"
                          aria-label={`${goal.status === "archived" ? "Reativar" : "Arquivar"} meta ${goal.name}`}
                          onClick={() => handleArchiveToggle(goal)}
                        >
                          {goal.status === "archived" ? <ArchiveRestore className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-negative" aria-label={`Excluir meta ${goal.name}`}>
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Excluir Meta</AlertDialogTitle>
                              <AlertDialogDescription>
                                Tem certeza que deseja excluir <strong>{goal.name}</strong>? Os aportes registrados
                                nesta meta também serão excluídos. Se algum aporte moveu dinheiro entre contas,
                                esse movimento continua nas suas transações como uma transferência comum.
                                Esta ação não pode ser desfeita.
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
                      <span className="num text-xl font-semibold tracking-tight text-foreground">{formatCurrency(goal.currentAmount)}</span>
                      <span className="num text-xs text-muted-foreground">de {formatCurrency(goal.targetAmount)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden mb-2">
                      <div className={`h-full rounded-full transition-[width] duration-300 ease-out ${status.bar}`} style={{ width: `${Math.min(Math.max(goal.percentage, 0), 100)}%` }} />
                    </div>
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-muted-foreground">
                        {goal.status === "completed"
                          ? "Meta concluída"
                          : goal.daysRemaining !== null
                            ? goal.isOverdue
                              ? `Prazo vencido há ${Math.abs(goal.daysRemaining)} dia(s)`
                              : goal.daysRemaining === 0
                                ? "Vence hoje"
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

      <FormDialog
        open={showForm}
        onOpenChange={setShowForm}
        title={editingGoal ? "Editar Meta" : "Nova Meta"}
        description={editingGoal ? "Atualize os dados da meta" : "Defina um objetivo financeiro com prazo"}
        onSubmit={handleSubmit}
        submitLabel={editingGoal ? "Salvar Alterações" : "Criar Meta"}
        submitting={createGoal.isPending || updateGoal.isPending}
      >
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
                      <SelectItem key={account.id} value={account.id}>{accountOptionLabel(account)}</SelectItem>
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
      </FormDialog>

      <FormDialog
        open={!!contributingGoal}
        onOpenChange={(open) => !open && setContributingGoal(null)}
        size="sm"
        title="Novo Aporte"
        description={contributingGoal ? `Registrar aporte em "${contributingGoal.name}"` : undefined}
        onSubmit={handleAddContribution}
        submitLabel="Registrar Aporte"
        submitting={addContribution.isPending}
      >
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
              <Label>De qual conta saiu? (opcional)</Label>
              <Select
                value={contributionForm.fromAccountId || "none"}
                onValueChange={(value) => setContributionForm({ ...contributionForm, fromAccountId: value === "none" ? "" : value })}
              >
                <SelectTrigger className="mt-1" aria-label="Conta de origem do aporte"><SelectValue placeholder="Nenhuma" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhuma (já estava guardado)</SelectItem>
                  {originAccounts.map((account) => (
                    <SelectItem key={account.id} value={account.id}>{accountOptionLabel(account)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">{originHint}</p>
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
      </FormDialog>
      {viewingGoal && (
        <GoalContributionsDialog goal={viewingGoal} readOnly={isReadOnly(viewingGoal.userId)} onClose={() => setViewingGoal(null)} />
      )}
      {completingGoal && <CompleteGoalDialog goal={completingGoal} onClose={() => setCompletingGoal(null)} />}
    </AppLayout>
  );
}
