import { AppLayout } from "@/components/AppLayout";
import { OwnerBadge } from "@/components/OwnerBadge";
import { useDataScope } from "@/hooks/useDataScope";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat, StatRow } from "@/components/data/Stat";
import { EmptyState } from "@/components/data/EmptyState";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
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
import { Landmark, PiggyBank, CreditCard, Banknote, Wallet, Plus, Pencil, Trash2, Archive, ArchiveRestore, Building2, TrendingUp, Scale } from "lucide-react";
import { BankConnectionsPanel } from "@/components/open-finance/BankConnectionsPanel";
import { CardBillsDialog } from "@/components/open-finance/CardBillsDialog";
import { CreditCardDetails } from "@/components/accounts/CreditCardDetails";
import { AdjustBalanceDialog } from "@/components/accounts/AdjustBalanceDialog";
import { parseCurrencyInput } from "@/lib/utils";
import { dayOfDate, effectiveCycle } from "@/lib/billing-month";
import { InvestmentAccountDetails } from "@/components/accounts/InvestmentAccountDetails";
import { InstitutionAvatar } from "@/components/institutions/InstitutionAvatar";
import { InstitutionDialog } from "@/components/institutions/InstitutionDialog";
import { InstitutionSelect } from "@/components/institutions/InstitutionSelect";
import { InstitutionsPanel } from "@/components/institutions/InstitutionsPanel";
import { useInstitutions, type Institution } from "@/hooks/useInstitutions";
import { Fragment, useState } from "react";
import {
  useAccounts,
  useAccountsSummary,
  useCreateAccount,
  useUpdateAccount,
  useArchiveAccount,
  useUnarchiveAccount,
  useDeleteAccount,
  ACCOUNT_TYPE_LABELS,
  type Account,
  type AccountType,
  type CreditCardOverview,
} from "@/hooks/useAccounts";
import { useToast } from "@/hooks/use-toast";
import { usePlanLimitToast } from "@/hooks/usePlanLimitToast";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";

const typeIcons: Record<AccountType, React.ElementType> = {
  checking: Landmark,
  savings: PiggyBank,
  investment: TrendingUp,
  credit_card: CreditCard,
  cash: Banknote,
  other: Wallet,
};

const emptyForm = {
  name: "",
  type: "checking" as AccountType,
  institutionId: null as string | null,
  sharedWithFamily: false,
  /** Saldo atual informado no cadastro (texto): vira um ajuste, não saldo inicial. */
  openingBalance: "",
  /** Cartão: dia do mês (texto) em que a fatura fecha e vence. O limite é só do cartão manual. */
  closingDay: "",
  dueDay: "",
  creditLimit: "",
};

/** Texto do dia do mês: vazio = sem valor; senão inteiro de 1 a 31, ou NaN. */
function parseDayOfMonth(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  return Number.isInteger(value) && value >= 1 && value <= 31 ? value : Number.NaN;
}

/** Vencimento do banco oferecido no cartão conectado que ainda não tem um dia salvo. */
function suggestedDueDay(account: Account | null): string {
  if (account?.source !== "open_finance" || account.dueDay != null) return "";
  return String(dayOfDate(account.dueDate) ?? "");
}

export default function Accounts() {
  const formatCurrency = useFormatCurrency();
  const [showArchived, setShowArchived] = useState(false);
  // Contas de investimento ficam fora da grade até a pessoa pedir: o que importa nelas é o investido.
  const [showInvestmentAccounts, setShowInvestmentAccounts] = useState(false);
  const { data: accounts, isLoading, isError: accountsError, refetch: refetchAccounts } = useAccounts(showArchived);
  const { data: summary, isLoading: summaryLoading } = useAccountsSummary();
  const { data: ownInstitutions = [] } = useInstitutions();
  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount();
  const archiveAccount = useArchiveAccount();
  const unarchiveAccount = useUnarchiveAccount();
  const deleteAccount = useDeleteAccount();
  const { toast } = useToast();
  const showPlanLimit = usePlanLimitToast();
  const { isReadOnly, canShare } = useDataScope();

  const [showForm, setShowForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [billsAccount, setBillsAccount] = useState<Account | null>(null);
  const [formData, setFormData] = useState(emptyForm);
  const [editingInstitution, setEditingInstitution] = useState<Institution | null>(null);
  const [adjustingAccount, setAdjustingAccount] = useState<{ id: string; name: string; balance: number } | null>(null);

  const loading = isLoading || summaryLoading;
  const balanceByAccountId = new Map((summary?.accounts ?? []).map((a) => [a.id, a.balance]));

  // Cartão de crédito é dívida, não saldo: fica numa seção própria, fora da grade de contas.
  const creditCards = (accounts ?? []).filter((account) => account.type === "credit_card");
  const investmentAccounts = (accounts ?? []).filter((account) => account.type === "investment");
  const bankAccounts = (accounts ?? []).filter(
    (account) => account.type !== "credit_card" && (showInvestmentAccounts || account.type !== "investment"),
  );
  const overviewByAccountId = new Map((summary?.creditCards ?? []).map((card) => [card.accountId, card]));
  // Soma das faturas em aberto (estimadas) dos cartões conectados, em centavos para não acumular erro.
  const openBillsTotal =
    (summary?.creditCards ?? []).reduce((sum, card) => sum + Math.round((card.openBill?.estimatedAmount ?? 0) * 100), 0) / 100;
  // Sem o resumo do cartão (carregando ou API antiga), o saldo negativo da conta é o gasto.
  const cardOverview = (account: Account): CreditCardOverview => {
    const known = overviewByAccountId.get(account.id);
    if (known) return known;
    const outstanding = Math.max(0, -(balanceByAccountId.get(account.id) ?? account.initialBalance));
    const creditLimit = account.creditLimit ?? null;
    const availableCreditLimit = account.availableCreditLimit ?? null;
    return {
      accountId: account.id,
      connected: account.source === "open_finance",
      creditLimit,
      availableCreditLimit,
      usedLimit: creditLimit !== null && availableCreditLimit !== null ? Math.max(0, creditLimit - availableCreditLimit) : outstanding,
      outstanding,
      lastClosedBill: null,
      openBill: null,
    };
  };

  // Contas agrupadas pela instituição (o banco); as sem instituição ficam por último.
  const groupedAccounts = (() => {
    const groups = new Map<string, { key: string; institution: Account["institution"]; accounts: Account[] }>();
    for (const account of bankAccounts) {
      const key = account.institutionId ?? "none";
      const group = groups.get(key) ?? { key, institution: account.institution ?? null, accounts: [] };
      group.accounts.push(account);
      groups.set(key, group);
    }
    return [...groups.values()].sort((a, b) => {
      if (a.key === "none") return 1;
      if (b.key === "none") return -1;
      return (a.institution?.name ?? "").localeCompare(b.institution?.name ?? "");
    });
  })();

  const openCreateForm = () => {
    setEditingAccount(null);
    setFormData(emptyForm);
    setShowForm(true);
  };

  const openEditForm = (account: Account) => {
    setEditingAccount(account);
    setFormData({
      name: account.name,
      type: account.type,
      institutionId: account.institutionId ?? null,
      sharedWithFamily: account.sharedWithFamily ?? false,
      openingBalance: "",
      closingDay: account.closingDay != null ? String(account.closingDay) : "",
      dueDay: account.dueDay != null ? String(account.dueDay) : suggestedDueDay(account),
      creditLimit: account.creditLimit != null && account.source !== "open_finance" ? String(account.creditLimit).replace(".", ",") : "",
    });
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (!formData.name.trim()) {
      toast({ title: "Informe um nome para a conta", variant: "destructive" });
      return;
    }

    // Conta conectada: a instituição vem do banco; nas demais ela é obrigatória.
    const connected = editingAccount?.source === "open_finance";
    const { institutionId } = formData;
    if (!connected && !institutionId) {
      toast({ title: "Selecione a instituição", variant: "destructive" });
      return;
    }

    // Saldo atual (opcional, só na criação e fora de cartão): o servidor o lança como ajuste.
    const wantsOpeningBalance = !editingAccount && formData.type !== "credit_card" && formData.openingBalance.trim() !== "";
    const openingBalance = wantsOpeningBalance ? parseCurrencyInput(formData.openingBalance) : undefined;
    if (wantsOpeningBalance && !Number.isFinite(openingBalance)) {
      toast({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
      return;
    }

    // Ciclo do cartão: fechamento e vencimento vêm juntos. No conectado o banco pode não informar.
    const hasCycleFields = formData.type === "credit_card";
    const hasLimitField = hasCycleFields && !connected;
    // Só a sugestão do banco, sem mexer: a pessoa não informou ciclo nenhum.
    const untouchedSuggestion = formData.closingDay.trim() === "" && formData.dueDay === suggestedDueDay(editingAccount);
    const closingDay = hasCycleFields ? parseDayOfMonth(formData.closingDay) : null;
    const dueDay = hasCycleFields && !untouchedSuggestion ? parseDayOfMonth(formData.dueDay) : null;
    if (Number.isNaN(closingDay) || Number.isNaN(dueDay)) {
      toast({ title: "O dia deve ser um número de 1 a 31", variant: "destructive" });
      return;
    }
    if (hasCycleFields && (closingDay === null) !== (dueDay === null)) {
      toast({ title: "Informe o dia de fechamento e o de vencimento juntos", variant: "destructive" });
      return;
    }
    const wantsLimit = hasLimitField && formData.creditLimit.trim() !== "";
    const creditLimit = wantsLimit ? parseCurrencyInput(formData.creditLimit) : null;
    if (wantsLimit && (creditLimit === null || !Number.isFinite(creditLimit) || creditLimit < 0)) {
      toast({ title: "Informe um limite válido, como 5.000,00", variant: "destructive" });
      return;
    }
    // Ao editar, campo em branco limpa (null); ao criar, em branco simplesmente não envia.
    const updateCycle = hasCycleFields
      ? { closingDay, dueDay, ...(hasLimitField ? { creditLimit: wantsLimit ? creditLimit : null } : {}) }
      : {};
    const createCycle = {
      ...(closingDay !== null && dueDay !== null ? { closingDay, dueDay } : {}),
      ...(wantsLimit && creditLimit !== null ? { creditLimit } : {}),
    };

    // A conta nasce zerada e o saldo vem das transações: não há "saldo inicial".
    const payload = {
      name: formData.name.trim(),
      type: formData.type,
      ...(canShare ? { sharedWithFamily: formData.sharedWithFamily } : {}),
    };

    try {
      if (editingAccount) {
        await updateAccount.mutateAsync({ id: editingAccount.id, ...payload, ...updateCycle, ...(institutionId && !connected ? { institutionId } : {}) });
        toast({ title: "Conta atualizada!" });
      } else {
        // Criar só chega aqui com instituição (validado acima).
        await createAccount.mutateAsync({
          ...payload,
          ...createCycle,
          institutionId: institutionId as string,
          ...(openingBalance ? { openingBalance } : {}),
        });
        toast({ title: "Conta criada!" });
      }
      setShowForm(false);
    } catch (error: unknown) {
      if (showPlanLimit(error)) return;
      toast({
        title: editingAccount ? "Erro ao atualizar conta" : "Erro ao criar conta",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  const handleArchiveToggle = async (account: Account) => {
    try {
      if (account.archivedAt) {
        await unarchiveAccount.mutateAsync(account.id);
        toast({ title: "Conta reativada!" });
      } else {
        await archiveAccount.mutateAsync(account.id);
        toast({ title: "Conta arquivada!" });
      }
    } catch (error: unknown) {
      if (showPlanLimit(error)) return;
      toast({ title: "Erro ao atualizar conta", variant: "destructive" });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteAccount.mutateAsync(id);
      toast({ title: "Conta excluída!" });
    } catch (error: unknown) {
      toast({
        title: "Erro ao excluir conta",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  // Cabeçalho comum a contas e cartões: ícone, nome, selos e ações.
  const renderAccountHeader = (account: Account, options: { showInstitution?: boolean } = {}) => {
    const Icon = typeIcons[account.type] ?? Wallet;
    const readOnly = isReadOnly(account.userId);
    const connected = account.source === "open_finance";

    return (
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <Icon className="h-5 w-5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
          <div>
            <h3 className="text-sm font-medium text-foreground">{account.name}</h3>
        {options.showInstitution && account.institution && (
          <p className="text-xs text-muted-foreground">{account.institution.name}</p>
        )}
            <div className="flex items-center gap-1 flex-wrap">
              <Badge variant="neutral">{ACCOUNT_TYPE_LABELS[account.type]}</Badge>
              {connected && <Badge variant="neutral">Conectada</Badge>}
              {account.archivedAt && <Badge variant="neutral">Arquivada</Badge>}
              {canShare && !readOnly && account.sharedWithFamily && (
                <Badge variant="neutral">Compartilhada</Badge>
              )}
              <OwnerBadge userId={account.userId} />
            </div>
          </div>
        </div>
        {!readOnly && <div className="flex gap-1">
          {!connected && !account.archivedAt && account.type !== "credit_card" && (
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-primary"
              aria-label={"Ajustar saldo de " + account.name}
              title="Ajustar saldo"
              onClick={() => setAdjustingAccount({
                id: account.id,
                name: account.name,
                balance: balanceByAccountId.get(account.id) ?? account.initialBalance,
              })}
            >
              <Scale className="h-3 w-3" />
            </Button>
          )}
          <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-primary" aria-label="Editar conta" onClick={() => openEditForm(account)}>
            <Pencil className="h-3 w-3" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-muted-foreground hover:text-primary"
            onClick={() => handleArchiveToggle(account)}
          >
            {account.archivedAt ? <ArchiveRestore className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
          </Button>
          {!connected && <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-negative" aria-label="Excluir conta">
                <Trash2 className="h-3 w-3" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Excluir Conta</AlertDialogTitle>
                <AlertDialogDescription>
                  Tem certeza que deseja excluir <strong>{account.name}</strong>? Contas com
                  transações vinculadas não podem ser excluídas — use arquivar nesse caso.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-negative hover:bg-negative/90"
                  onClick={() => handleDelete(account.id)}
                >
                  Excluir
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>}
        </div>}
      </div>
    );
  };

  return (
    <AppLayout title="Contas" subtitle="Suas instituições, contas e cartões em um só lugar">
      <div className="space-y-6">
        <BankConnectionsPanel />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <Stat
            size="hero"
            label="Saldo em contas"
            value={formatCurrency(summary?.totalBalance ?? 0)}
            hint="Não inclui cartões de crédito"
            loading={loading}
          />
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Switch id="show-archived" checked={showArchived} onCheckedChange={setShowArchived} />
              <Label htmlFor="show-archived" className="text-sm text-muted-foreground">Mostrar arquivadas</Label>
            </div>
            {investmentAccounts.length > 0 && (
              <div className="flex items-center gap-2">
                <Switch id="show-investment-accounts" checked={showInvestmentAccounts} onCheckedChange={setShowInvestmentAccounts} />
                <Label htmlFor="show-investment-accounts" className="text-sm text-muted-foreground">Mostrar contas de investimento</Label>
              </div>
            )}
            <Button onClick={openCreateForm} className="gap-2">
              <Plus className="h-4 w-4" /> Nova Conta
            </Button>
          </div>
        </div>

        <section aria-label="Contas" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <Card key={i}><CardContent className="p-6"><Skeleton className="h-24 w-full" /></CardContent></Card>
            ))
          ) : accountsError ? (
            <QueryErrorState className="col-span-full" title="Não foi possível carregar as contas" onRetry={() => refetchAccounts()} />
          ) : !accounts || accounts.length === 0 ? (
            <EmptyState
              className="col-span-full"
              title="Nenhuma conta cadastrada"
              description='Clique em "Nova Conta" para começar.'
            />
          ) : bankAccounts.length === 0 ? (
            <EmptyState
              className="col-span-full"
              title="Nenhuma conta bancária cadastrada"
              description={
                investmentAccounts.length > 0 && !showInvestmentAccounts
                  ? 'Suas contas de investimento estão ocultas: ative "Mostrar contas de investimento" para vê-las.'
                  : "Seus cartões estão logo abaixo. Cadastre uma conta corrente ou poupança para ver o saldo em contas."
              }
            />
          ) : (
            groupedAccounts.map((group) => (
              <Fragment key={group.key}>
                <div className="col-span-full flex items-center gap-2 pt-2">
                  {group.institution ? (
                    <InstitutionAvatar sigla={group.institution.sigla} color={group.institution.color} />
                  ) : (
                    <Building2 className="h-5 w-5 text-muted-foreground" />
                  )}
                  <h2 className="text-sm font-semibold text-foreground">
                    {group.institution?.name ?? "Sem instituição"}
                  </h2>
                  {group.institution && ownInstitutions.some((i) => i.id === group.institution?.id) && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-muted-foreground hover:text-primary"
                      aria-label={"Editar instituição " + group.institution.name}
                      onClick={() => setEditingInstitution(ownInstitutions.find((i) => i.id === group.institution?.id) ?? null)}
                    >
                      <Pencil className="h-3 w-3" />
                    </Button>
                  )}
                </div>
                {group.accounts.map((account) => {
                  const balance = balanceByAccountId.get(account.id) ?? account.initialBalance;
                  return (
                    <Card key={account.id} data-account-id={account.id} className={account.archivedAt ? "opacity-60" : ""}>
                      <CardContent className="p-5">
                        {renderAccountHeader(account)}
                        {account.type === "investment" ? (
                          <InvestmentAccountDetails accountId={account.id} />
                        ) : (
                          <p className={`num text-xl font-semibold tracking-tight ${balance < 0 ? "text-negative" : "text-foreground"}`}>
                            {formatCurrency(balance)}
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </Fragment>
            ))
          )}
        </section>

        {!loading && creditCards.length > 0 && (
          <section aria-labelledby="credit-cards-heading" className="space-y-4 border-t pt-6">
            <h2 id="credit-cards-heading" className="text-base font-semibold text-foreground">Cartões de crédito</h2>
            {/* Fatura em aberto primeiro: é o que o usuário precisa pagar. O total é a dívida inteira no cartão. */}
            <StatRow>
              <Stat label="Faturas em aberto" value={formatCurrency(openBillsTotal)} hint="Estimativa do ciclo atual" />
              <Stat label="Total em aberto nos cartões" value={formatCurrency(summary?.creditCardDebt ?? 0)} />
            </StatRow>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {creditCards.map((account) => (
                <Card key={account.id} data-account-id={account.id} className={account.archivedAt ? "opacity-60" : ""}>
                  <CardContent className="p-5">
                    {renderAccountHeader(account, { showInstitution: true })}
                    <CreditCardDetails overview={cardOverview(account)} onShowBills={() => setBillsAccount(account)} />
                    {!account.archivedAt && !effectiveCycle(account) && (
                      <p className="mt-3 border-t pt-3 text-xs text-warning" role="note">
                        Sem fechamento e vencimento, as compras contam pela data da compra.
                        {!isReadOnly(account.userId) && " Edite o cartão para informar o ciclo."}
                      </p>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}

        {!loading && <InstitutionsPanel accounts={accounts ?? []} />}
      </div>

      <FormDialog
        open={showForm}
        onOpenChange={setShowForm}
        title={editingAccount ? "Editar Conta" : "Nova Conta"}
        description={editingAccount ? "Atualize os dados da conta" : "Cadastre uma conta bancária ou cartão"}
        onSubmit={handleSubmit}
        submitLabel={editingAccount ? "Salvar Alterações" : "Criar Conta"}
        submitting={createAccount.isPending || updateAccount.isPending}
      >
            <div>
              <Label>Nome</Label>
              <Input
                className="mt-1"
                placeholder="Ex.: Cartão Roxo"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>
            {editingAccount?.source !== "open_finance" && (
              <>
                <div>
                  <Label>Tipo</Label>
                  <Select value={formData.type} onValueChange={(value: AccountType) => setFormData({ ...formData, type: value })}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {formData.type === "investment" && (
                  <p className="-mt-2 text-xs text-muted-foreground">
                    O saldo desta conta é só o caixa. O que você investe entra em Investimentos e se atrela a esta conta automaticamente.
                  </p>
                )}
                <div>
                  <Label htmlFor="account-institution">Instituição *</Label>
                  <InstitutionSelect
                    id="account-institution"
                    required
                    value={formData.institutionId}
                    onChange={(institutionId) => setFormData({ ...formData, institutionId })}
                  />
                </div>
              </>
            )}
            {formData.type === "credit_card" && (
              <div className="space-y-3 rounded-lg border p-3">
                <p className="text-sm font-medium">Ciclo da fatura (opcional)</p>
                <p className="text-xs text-muted-foreground">
                  Compra no dia do fechamento ou depois vai para a próxima fatura. Sem os dois dias, vale a data da compra.
                  Salvar reorganiza o histórico deste cartão.
                </p>
                {editingAccount?.source === "open_finance" && (
                  <p className="text-xs text-muted-foreground">
                    O vencimento vem sugerido pelo banco. Em branco, valem as datas que o banco informar.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="account-closing-day">Dia de fechamento</Label>
                    <Input
                      id="account-closing-day"
                      className="mt-1"
                      type="text"
                      inputMode="numeric"
                      placeholder="Ex.: 10"
                      value={formData.closingDay}
                      onChange={(e) => setFormData({ ...formData, closingDay: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="account-due-day">Dia de vencimento</Label>
                    <Input
                      id="account-due-day"
                      className="mt-1"
                      type="text"
                      inputMode="numeric"
                      placeholder="Ex.: 17"
                      value={formData.dueDay}
                      onChange={(e) => setFormData({ ...formData, dueDay: e.target.value })}
                    />
                  </div>
                </div>
                {editingAccount?.source !== "open_finance" && (
                  <div>
                    <Label htmlFor="account-credit-limit">Limite (opcional)</Label>
                    <Input
                      id="account-credit-limit"
                      className="mt-1"
                      type="text"
                      inputMode="decimal"
                      placeholder="0,00"
                      value={formData.creditLimit}
                      onChange={(e) => setFormData({ ...formData, creditLimit: e.target.value })}
                    />
                  </div>
                )}
              </div>
            )}
            {!editingAccount && formData.type !== "credit_card" && (
              <div>
                <Label htmlFor="account-opening-balance">Saldo atual (opcional)</Label>
                <Input
                  id="account-opening-balance"
                  className="mt-1"
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={formData.openingBalance}
                  onChange={(e) => setFormData({ ...formData, openingBalance: e.target.value })}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Se já há dinheiro nesta conta, informe quanto. É lançado como um ajuste, que não conta como receita nem gasto.
                </p>
              </div>
            )}
            {canShare && (
              <div className="flex items-start gap-3 rounded-lg border p-3">
                <Switch
                  id="account-shared"
                  checked={formData.sharedWithFamily}
                  onCheckedChange={(checked) => setFormData({ ...formData, sharedWithFamily: checked })}
                />
                <div>
                  <Label htmlFor="account-shared">Compartilhar com a família</Label>
                  <p className="text-xs text-muted-foreground">
                    O grupo passa a ver esta conta e as transações dela (somente leitura).
                  </p>
                </div>
              </div>
            )}
      </FormDialog>
      <InstitutionDialog
        open={editingInstitution !== null}
        onOpenChange={(open) => { if (!open) setEditingInstitution(null); }}
        institution={editingInstitution}
      />
      <CardBillsDialog account={billsAccount} onClose={() => setBillsAccount(null)} />
      {adjustingAccount && <AdjustBalanceDialog account={adjustingAccount} onClose={() => setAdjustingAccount(null)} />}
    </AppLayout>
  );
}
