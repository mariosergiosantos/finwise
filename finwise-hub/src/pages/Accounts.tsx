import { AppLayout } from "@/components/AppLayout";
import { OwnerBadge } from "@/components/OwnerBadge";
import { useDataScope } from "@/hooks/useDataScope";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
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
import { Landmark, PiggyBank, CreditCard, Banknote, Wallet, Plus, Pencil, Trash2, Archive, ArchiveRestore, Building2 } from "lucide-react";
import { BankConnectionsPanel } from "@/components/open-finance/BankConnectionsPanel";
import { CardBillsDialog } from "@/components/open-finance/CardBillsDialog";
import { InstitutionAvatar } from "@/components/institutions/InstitutionAvatar";
import { InstitutionDialog } from "@/components/institutions/InstitutionDialog";
import { InstitutionSelect } from "@/components/institutions/InstitutionSelect";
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
} from "@/hooks/useAccounts";
import { useToast } from "@/hooks/use-toast";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";

const typeIcons: Record<AccountType, React.ElementType> = {
  checking: Landmark,
  savings: PiggyBank,
  credit_card: CreditCard,
  cash: Banknote,
  other: Wallet,
};

const emptyForm = {
  name: "",
  type: "checking" as AccountType,
  institutionId: null as string | null,
  initialBalance: "",
  sharedWithFamily: false,
};

export default function Accounts() {
  const formatCurrency = useFormatCurrency();
  const [showArchived, setShowArchived] = useState(false);
  const { data: accounts, isLoading } = useAccounts(showArchived);
  const { data: summary, isLoading: summaryLoading } = useAccountsSummary();
  const { data: ownInstitutions = [] } = useInstitutions();
  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount();
  const archiveAccount = useArchiveAccount();
  const unarchiveAccount = useUnarchiveAccount();
  const deleteAccount = useDeleteAccount();
  const { toast } = useToast();
  const { isReadOnly, canShare } = useDataScope();

  const [showForm, setShowForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [billsAccount, setBillsAccount] = useState<Account | null>(null);
  const [formData, setFormData] = useState(emptyForm);
  const [editingInstitution, setEditingInstitution] = useState<Institution | null>(null);

  const loading = isLoading || summaryLoading;
  const balanceByAccountId = new Map((summary?.accounts ?? []).map((a) => [a.id, a.balance]));

  // Contas agrupadas pela instituição (o banco); as sem instituição ficam por último.
  const groupedAccounts = (() => {
    const groups = new Map<string, { key: string; institution: Account["institution"]; accounts: Account[] }>();
    for (const account of accounts ?? []) {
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
      initialBalance: String(account.initialBalance).replace(".", ","),
      sharedWithFamily: account.sharedWithFamily ?? false,
    });
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (!formData.name.trim()) {
      toast({ title: "Informe um nome para a conta", variant: "destructive" });
      return;
    }

    const payload = {
      name: formData.name.trim(),
      type: formData.type,
      institutionId: formData.institutionId,
      initialBalance: formData.initialBalance
        ? parseFloat(formData.initialBalance.replace(",", "."))
        : 0,
      ...(canShare ? { sharedWithFamily: formData.sharedWithFamily } : {}),
    };

    try {
      if (editingAccount) {
        await updateAccount.mutateAsync({ id: editingAccount.id, ...payload });
        toast({ title: "Conta atualizada!" });
      } else {
        await createAccount.mutateAsync(payload);
        toast({ title: "Conta criada!" });
      }
      setShowForm(false);
    } catch (error: unknown) {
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
    } catch {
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

  return (
    <AppLayout title="Contas" subtitle="Suas instituições, contas e cartões em um só lugar">
      <div className="space-y-6">
        <BankConnectionsPanel />
        <Card className="animate-fade-in">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <CardTitle className="text-base font-heading">Saldo em Contas</CardTitle>
                <p className="text-xs text-muted-foreground">Soma do saldo inicial com as transações confirmadas</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <Switch id="show-archived" checked={showArchived} onCheckedChange={setShowArchived} />
                  <Label htmlFor="show-archived" className="text-xs text-muted-foreground">Mostrar arquivadas</Label>
                </div>
                <Button size="sm" onClick={openCreateForm} className="gap-1">
                  <Plus className="h-3 w-3" /> Nova Conta
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-40" />
            ) : (
              <p className="text-2xl font-heading font-bold text-foreground">
                {formatCurrency(summary?.totalBalance ?? 0)}
              </p>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <Card key={i}><CardContent className="p-6"><Skeleton className="h-24 w-full" /></CardContent></Card>
            ))
          ) : !accounts || accounts.length === 0 ? (
            <div className="col-span-full text-center py-8 text-muted-foreground text-sm">
              Nenhuma conta cadastrada. Clique em "Nova Conta" para começar.
            </div>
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
              const Icon = typeIcons[account.type] ?? Wallet;
              const balance = balanceByAccountId.get(account.id) ?? account.initialBalance;
              const readOnly = isReadOnly(account.userId);
              const connected = account.source === "open_finance";

              return (
                <Card key={account.id} className={`animate-fade-in ${account.archivedAt ? "opacity-60" : ""}`}>
                  <CardContent className="p-6">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl flex items-center justify-center bg-primary/10">
                          <Icon className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-foreground">{account.name}</h3>
                          <div className="flex items-center gap-1 flex-wrap">
                            <Badge variant="secondary" className="text-xs">{ACCOUNT_TYPE_LABELS[account.type]}</Badge>
                            {connected && <Badge variant="outline" className="text-xs">Conectada</Badge>}
                            {account.archivedAt && <Badge variant="outline" className="text-xs">Arquivada</Badge>}
                            {canShare && !readOnly && account.sharedWithFamily && (
                              <Badge variant="outline" className="text-xs">Compartilhada</Badge>
                            )}
                            <OwnerBadge userId={account.userId} />
                          </div>
                        </div>
                      </div>
                      {!readOnly && <div className="flex gap-1">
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

                    <p className={`text-2xl font-heading font-bold ${balance < 0 ? "text-negative" : "text-foreground"}`}>
                      {formatCurrency(balance)}
                    </p>
                    {connected && account.type === "credit_card" && (
                      <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setBillsAccount(account)}>
                        Ver faturas
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
                })}
              </Fragment>
            ))
          )}
        </div>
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
                <div>
                  <Label htmlFor="account-institution">Instituição (opcional)</Label>
                  <InstitutionSelect
                    id="account-institution"
                    value={formData.institutionId}
                    onChange={(institutionId) => setFormData({ ...formData, institutionId })}
                  />
                </div>
                <div>
                  <Label>Saldo Inicial (R$)</Label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    className="mt-1"
                    value={formData.initialBalance}
                    onChange={(e) => setFormData({ ...formData, initialBalance: e.target.value })}
                  />
                </div>
              </>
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
    </AppLayout>
  );
}
