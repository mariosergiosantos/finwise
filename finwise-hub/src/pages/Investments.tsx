import { AppLayout } from "@/components/AppLayout";
import { OwnerBadge } from "@/components/OwnerBadge";
import { useDataScope } from "@/hooks/useDataScope";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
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
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Plus, Trash2, Building2, Pencil, Search, X, ArrowLeftRight } from "lucide-react";
import { useEffect, useState } from "react";
import { InvestmentMovementsDialog } from "@/components/investments/InvestmentMovementsDialog";
import { InvestmentAccountSelect } from "@/components/accounts/InvestmentAccountSelect";
import { investmentAccountLabel } from "@/components/accounts/investment-account-label";
import { useInvestments, useCreateInvestment, useUpdateInvestment, useDeleteInvestment, useInvestmentsSummary, type Investment } from "@/hooks/useInvestments";
import { useInstitutions } from "@/hooks/useInstitutions";
import { useAccounts, useOwnAccounts } from "@/hooks/useAccounts";
import { useToast } from "@/hooks/use-toast";
import { parseCurrencyInput, todayLocal } from "@/lib/utils";
import { Stat, StatRow } from "@/components/data/Stat";
import { EmptyState } from "@/components/data/EmptyState";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { BreakdownDonut } from "@/components/data/BreakdownDonut";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
import { isUpgradeRequiredError } from "@/lib/plan-gate";

const investmentTypes = [
  { value: 'fixed_income', label: 'Renda Fixa' },
  { value: 'variable_income', label: 'Renda Variável' },
  { value: 'private_pension', label: 'Previdência Privada' },
  { value: 'funds', label: 'Fundos' },
  { value: 'savings', label: 'Poupança' },
  { value: 'crypto', label: 'Criptomoedas' },
  { value: 'others', label: 'Outros' },
];

const rateTypes = [
  { value: 'prefixado', label: 'Prefixado' },
  { value: 'posfixado', label: 'Pós-fixado (CDI/IPCA)' },
  { value: 'hibrido', label: 'Híbrido' },
];

const statusOptions = [
  { value: 'active', label: 'Ativo' },
  { value: 'redeemed', label: 'Resgatado' },
  { value: 'matured', label: 'Vencido' },
];

export default function Investments() {
  const formatCurrency = useFormatCurrency();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  // Filtros da lista. Resgatados ficam ocultos até o usuário pedir; texto só consulta após uma pausa.
  const [searchInput, setSearchInput] = useState("");
  // Instituição vem de um combo com as instituições do sistema: vale na hora, sem pausa.
  const [institutionFilter, setInstitutionFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [includeRedeemed, setIncludeRedeemed] = useState(false);
  const debouncedSearch = useDebouncedValue(searchInput.trim());
  // Campo esvaziado (ou "Limpar filtros") vale na hora; só a digitação espera a pausa.
  const search = searchInput.trim() === "" ? "" : debouncedSearch;
  const { data: institutions = [] } = useInstitutions();

  // Filtro novo pode deixar a página atual vazia: sempre recomeça da primeira.
  useEffect(() => { setPage(1); }, [search, institutionFilter, typeFilter, includeRedeemed]);

  const { data: investmentsResponse, isLoading, error: investmentsError, refetch: refetchInvestments } = useInvestments(page, limit, {
    search,
    institution: institutionFilter,
    type: typeFilter,
    includeRedeemed,
  });
  const hasNarrowingFilter = Boolean(searchInput || institutionFilter || typeFilter);
  const hasActiveFilter = hasNarrowingFilter || includeRedeemed;
  const clearFilters = () => {
    setSearchInput("");
    setInstitutionFilter("");
    setTypeFilter("");
    setIncludeRedeemed(false);
  };
  const { data: summary, isLoading: summaryLoading, error: summaryError } = useInvestmentsSummary();
  // Total só do que bate com a busca; a consulta fica parada enquanto não há filtro.
  const { data: filteredSummary, isLoading: filteredLoading } = useInvestmentsSummary({
    enabled: hasNarrowingFilter,
    filters: { search, institution: institutionFilter, type: typeFilter },
  });
  const createInvestment = useCreateInvestment();
  const updateInvestment = useUpdateInvestment();
  const deleteInvestment = useDeleteInvestment();
  // Contas para mostrar a conta de cada investimento e para preencher a conta ao editar um legado.
  const { data: accounts = [] } = useAccounts();
  const { data: ownAccounts = [] } = useOwnAccounts();
  const accountsById = new Map(accounts.map((account) => [account.id, account]));
  const { toast } = useToast();

  const [editingId, setEditingId] = useState<string | null>(null);
  // Posição conectada ao banco: valores e conta vêm da sincronização; só o compartilhamento é do usuário.
  const [editingConnected, setEditingConnected] = useState(false);

  const [showNew, setShowNew] = useState(false);
  // Posição aberta no diálogo de movimentos. Guarda só o id: depois de cada movimento a lista recarrega e o diálogo
  // precisa do valor atual novo, não de uma cópia velha.
  const [movementsTargetId, setMovementsTargetId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    type: 'fixed_income',
    // Conta de investimentos a que o investimento fica atrelado; a instituição vem dela.
    accountId: null as string | null,
    amount: '',
    currentValue: '',
    startDate: todayLocal(),
    endDate: '',
    rate: '',
    rateType: 'prefixado',
    status: 'active',
    description: '',
    sharedWithFamily: false,
  });
  const { isReadOnly, canShare } = useDataScope();

  const loading = isLoading || summaryLoading;

  const investments = investmentsResponse?.data;
  const movementsInvestment = investments?.find((inv) => inv.id === movementsTargetId) ?? null;
  const meta = investmentsResponse?.meta;

  const resetForm = () => {
    setEditingId(null);
    setEditingConnected(false);
    setFormData({
      name: '',
      type: 'fixed_income',
      accountId: null,
      amount: '',
      currentValue: '',
      startDate: todayLocal(),
      endDate: '',
      rate: '',
      rateType: 'prefixado',
      status: 'active',
      description: '',
      sharedWithFamily: false,
    });
  };

  const handleSave = async () => {
    if (editingId && editingConnected) {
      try {
        if (canShare) await updateInvestment.mutateAsync({ id: editingId, shared_with_family: formData.sharedWithFamily });
        toast({ title: "Investimento atualizado!" });
        resetForm();
        setShowNew(false);
      } catch {
        toast({ title: "Erro ao atualizar investimento", variant: "destructive" });
      }
      return;
    }

    if (!formData.name || !formData.amount) {
      toast({ title: "Preencha os campos obrigatórios", variant: "destructive" });
      return;
    }
    if (!formData.accountId) {
      toast({ title: "Selecione a conta de investimentos", variant: "destructive" });
      return;
    }
    const amounts = [
      parseCurrencyInput(formData.amount),
      ...(formData.currentValue ? [parseCurrencyInput(formData.currentValue)] : []),
      ...(formData.rate ? [parseCurrencyInput(formData.rate)] : []),
    ];
    if (amounts.some((value) => !Number.isFinite(value) || value < 0)) {
      toast({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
      return;
    }

    // A instituição do investimento é a da conta escolhida (cópia usada em filtros, resumo e chat).
    const account = accountsById.get(formData.accountId);

    const payload = {
      name: formData.name,
      type: formData.type,
      institution: account?.institution?.name ?? null,
      institution_id: account?.institutionId ?? null,
      account_id: formData.accountId,
      amount: parseCurrencyInput(formData.amount),
      current_value: formData.currentValue ? parseCurrencyInput(formData.currentValue) : null,
      start_date: formData.startDate,
      end_date: formData.endDate || null,
      rate: formData.rate ? parseCurrencyInput(formData.rate) : null,
      rate_type: formData.rateType || null,
      status: formData.status,
      description: formData.description || null,
      ...(canShare ? { shared_with_family: formData.sharedWithFamily } : {}),
    };

    try {
      if (editingId) {
        await updateInvestment.mutateAsync({ id: editingId, ...payload });
        toast({ title: "Investimento atualizado!" });
      } else {
        await createInvestment.mutateAsync(payload);
        toast({ title: "Investimento criado!" });
      }
      resetForm();
      setShowNew(false);
    } catch {
      toast({ title: `Erro ao ${editingId ? 'atualizar' : 'criar'} investimento`, variant: "destructive" });
    }
  };

  const handleEdit = (inv: Investment) => {
    setEditingId(inv.id);
    setEditingConnected(inv.source === 'open_finance');
    setFormData({
      name: inv.name,
      type: inv.type,
      // Legado sem conta: sugere a conta de investimentos da mesma instituição, se houver.
      accountId:
        inv.account_id ??
        ownAccounts.find((account) => account.type === 'investment' && !!inv.institution_id && account.institutionId === inv.institution_id)?.id ??
        null,
      amount: String(inv.amount).replace('.', ','),
      currentValue: inv.currentValue != null ? String(inv.currentValue).replace('.', ',') : '',
      startDate: inv.startDate ? new Date(inv.startDate).toISOString().split('T')[0] : '',
      endDate: inv.endDate ? new Date(inv.endDate).toISOString().split('T')[0] : '',
      rate: inv.rate ? String(inv.rate).replace('.', ',') : '',
      rateType: inv.rateType || 'prefixado',
      status: inv.status,
      description: inv.description || '',
      sharedWithFamily: inv.sharedWithFamily ?? false,
    });
    setShowNew(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteInvestment.mutateAsync(id);
      toast({ title: "Investimento excluído!" });
    } catch {
      toast({ title: "Erro ao excluir", variant: "destructive" });
    }
  };

  const getTypeLabel = (type: string) => investmentTypes.find(t => t.value === type)?.label || type;
  const getStatusLabel = (status: string) => statusOptions.find(s => s.value === status)?.label || status;
  const getTypeChartData = () => {
    if (!summary?.byType) return [];
    return Object.entries(summary.byType).map(([key, value]) => ({
      name: getTypeLabel(key),
      value: value.current,
    })).sort((a, b) => b.value - a.value);
  };

  const getInstitutionChartData = () => {
    if (!summary?.byInstitution) return [];
    return Object.entries(summary.byInstitution).map(([key, value]) => ({
      name: key,
      value: value.current,
    })).sort((a, b) => b.value - a.value);
  };

  // Patrimônio é do plano pago: o core-finance-service responde 402 para o FREE. Sem isto a
  // tela mostrava a carteira zerada como se o usuário não tivesse investimentos.
  const requiresUpgrade = isUpgradeRequiredError(investmentsError) || isUpgradeRequiredError(summaryError);

  if (requiresUpgrade) {
    return (
      <AppLayout title="Investimentos" subtitle="Gerencie seus investimentos e acompanhe a evolução">
        <UpgradeRequiredCard
          title="Investimentos disponíveis nos planos pagos"
          description="Esta funcionalidade requer um plano superior. Faça upgrade para cadastrar investimentos, acompanhar a rentabilidade e ver a distribuição da sua carteira."
        />
      </AppLayout>
    );
  }

  return (
    <AppLayout title="Investimentos" subtitle="Gerencie seus investimentos e acompanhe a evolução">
      <div className="space-y-6">
        <section aria-label="Resumo da carteira" className="space-y-6">
          <Stat
            size="hero"
            label="Valor atual da carteira"
            value={formatCurrency(summary?.totalCurrentValue ?? 0)}
            hint={`${summary?.count ?? 0} ativo(s)`}
            loading={loading}
          />
          <StatRow className="border-t pt-5">
            <Stat label="Total investido" value={formatCurrency(summary?.totalInvested ?? 0)} loading={loading} />
            <Stat
              label="Rendimento"
              value={formatCurrency(summary?.totalReturns ?? 0)}
              tone={(summary?.totalReturns ?? 0) >= 0 ? 'positive' : 'negative'}
              hint={summary && summary.totalInvested > 0 ? `${summary.returnPercentage.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% sobre o investido` : undefined}
              loading={loading}
            />
          </StatRow>
        </section>

        {summary && summary.totalCurrentValue > 0 && (
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Alocação por instituição</CardTitle>
              </CardHeader>
              <CardContent>
                <BreakdownDonut data={getInstitutionChartData()} formatValue={formatCurrency} label="Alocação por instituição" />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Alocação por tipo</CardTitle>
              </CardHeader>
              <CardContent>
                <BreakdownDonut data={getTypeChartData()} formatValue={formatCurrency} label="Alocação por tipo" />
              </CardContent>
            </Card>
          </div>
        )}

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle>Meus investimentos</CardTitle>
              <div className="flex items-center gap-3">
                <Button size="sm" onClick={() => { resetForm(); setShowNew(true); }} className="gap-1">
                  <Plus className="h-3 w-3" /> Novo Investimento
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 pb-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_14rem]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  aria-label="Buscar por nome"
                  placeholder="Buscar por nome"
                  className="pl-9"
                  value={searchInput}
                  onChange={e => setSearchInput(e.target.value)}
                  maxLength={100}
                />
              </div>
              <Select value={institutionFilter || "all"} onValueChange={v => setInstitutionFilter(v === "all" ? "" : v)} aria-label="Filtrar por instituição">
                <SelectTrigger aria-label="Filtrar por instituição">
                  <Building2 className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <SelectValue placeholder="Instituição" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as instituições</SelectItem>
                  {institutions.map(i => (
                    <SelectItem key={i.id} value={i.name}>{i.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={typeFilter || "all"} onValueChange={v => setTypeFilter(v === "all" ? "" : v)} aria-label="Tipo de alocação">
                <SelectTrigger aria-label="Tipo de alocação"><SelectValue placeholder="Tipo de alocação" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os tipos</SelectItem>
                  {investmentTypes.map(t => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
              <div className="flex items-center gap-2">
                <Switch id="show-redeemed" checked={includeRedeemed} onCheckedChange={setIncludeRedeemed} />
                <Label htmlFor="show-redeemed" className="text-sm font-normal">Mostrar resgatados</Label>
              </div>
              {hasActiveFilter && (
                <Button variant="ghost" size="sm" onClick={clearFilters} className="gap-1">
                  <X className="h-3 w-3" /> Limpar filtros
                </Button>
              )}
            </div>
            {hasNarrowingFilter && (
              <section aria-label="Total da busca" className="mb-4 rounded-lg border bg-muted/30 p-4">
                <p className="mb-3 text-sm font-medium text-muted-foreground">
                  Total da busca · {filteredSummary?.count ?? 0} ativo(s)
                </p>
                <StatRow>
                  <Stat label="Valor atual" value={formatCurrency(filteredSummary?.totalCurrentValue ?? 0)} loading={filteredLoading} />
                  <Stat label="Investido" value={formatCurrency(filteredSummary?.totalInvested ?? 0)} loading={filteredLoading} />
                  <Stat
                    label="Rendimento"
                    value={formatCurrency(filteredSummary?.totalReturns ?? 0)}
                    tone={(filteredSummary?.totalReturns ?? 0) >= 0 ? 'positive' : 'negative'}
                    hint={filteredSummary && filteredSummary.totalInvested > 0 ? `${filteredSummary.returnPercentage.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% sobre o investido` : undefined}
                    loading={filteredLoading}
                  />
                </StatRow>
              </section>
            )}

            {loading ? (
              <div className="space-y-4">
                {[1, 2, 3].map(i => (
                  <Skeleton key={i} className="h-24 w-full" />
                ))}
              </div>
            ) : investmentsError ? (
              <QueryErrorState title="Não foi possível carregar os investimentos" onRetry={() => refetchInvestments()} />
            ) : !investments || investments.length === 0 ? (
              hasNarrowingFilter ? (
                <EmptyState
                  title="Nenhum investimento encontrado"
                  description="Nenhum investimento corresponde aos filtros. Ajuste a busca ou limpe os filtros."
                  action={<Button variant="outline" onClick={clearFilters}>Limpar filtros</Button>}
                />
              ) : (
                <EmptyState
                  title="Nenhum investimento cadastrado"
                  description="Cadastre seus investimentos para acompanhar rendimento e alocação. Investimentos resgatados ficam ocultos; ligue “Mostrar resgatados” para vê-los."
                  action={<Button onClick={() => setShowNew(true)}>Adicionar primeiro investimento</Button>}
                />
              )
            ) : (
              <div className="divide-y">
                {investments.map((inv) => {
                  const returns = (inv.currentValue ?? inv.amount) - inv.amount;
                  const returnPct = inv.amount > 0 ? (returns / inv.amount) * 100 : 0;
                  const account = inv.account_id ? accountsById.get(inv.account_id) : undefined;
                  return (
                    <div key={inv.id} className="py-5 first:pt-0 last:pb-0">
                      <div>
                        <div className="flex items-start justify-between mb-2">
                          <div>
                            <h3 className="text-sm font-medium text-foreground">{inv.name}</h3>
                            <div className="flex items-center gap-2 mt-1">
                              <Badge variant="neutral">{getTypeLabel(inv.type)}</Badge>
                              {inv.status !== 'active' && (
                                <Badge variant="neutral">{getStatusLabel(inv.status)}</Badge>
                              )}
                              {inv.source === 'open_finance' && <Badge variant="neutral">Conectado</Badge>}
                              {canShare && !isReadOnly(inv.userId) && inv.sharedWithFamily && (
                                <Badge variant="neutral">Compartilhado</Badge>
                              )}
                              <OwnerBadge userId={inv.userId} />
                            </div>
                          </div>
                          {!isReadOnly(inv.userId) && <div className="flex items-center gap-1">
                            {inv.source !== 'open_finance' && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-muted-foreground hover:text-primary"
                                aria-label={`Movimentar ${inv.name}`}
                                title="Aporte, resgate e atualização de valor"
                                onClick={() => setMovementsTargetId(inv.id)}
                              >
                                <ArrowLeftRight className="h-4 w-4" />
                              </Button>
                            )}
                            <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-primary" onClick={() => handleEdit(inv)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            {inv.source !== 'open_finance' && <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-negative">
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Excluir Investimento</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Tem certeza que deseja excluir este investimento? Esta ação não pode ser desfeita.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction
                                    className="bg-negative hover:bg-negative/90"
                                    onClick={() => handleDelete(inv.id)}
                                  >
                                    Excluir
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>}
                          </div>}
                        </div>

                        <div className="grid grid-cols-3 gap-4 mt-4">
                          <div>
                            <p className="text-xs text-muted-foreground">Investido</p>
                            <p className="num text-sm text-foreground">{formatCurrency(inv.amount)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Atual</p>
                            <p className="num text-sm font-medium text-foreground">{formatCurrency(inv.currentValue ?? inv.amount)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Rendimento</p>
                            <p className={`num text-sm ${returns >= 0 ? 'text-positive' : 'text-negative'}`}>
                              {returns >= 0 ? '+' : ''}{formatCurrency(returns)} ({returnPct.toFixed(1)}%)
                            </p>
                          </div>
                        </div>

                        {(account || inv.institution) && (
                          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span>
                              <Building2 className="h-3 w-3 inline mr-1" />
                              {account ? investmentAccountLabel(account) : inv.institution}
                            </span>
                            {!account && inv.source === 'open_finance' && (
                              <Badge
                                variant="neutral"
                                title="Atualize a conexão do banco em Contas para vincular esta posição a uma conta de investimentos."
                              >
                                Atualização pendente
                              </Badge>
                            )}
                            {!account && inv.source !== 'open_finance' && <Badge variant="neutral">Sem conta</Badge>}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {meta && meta.total > 0 && (
              <div className="pt-4 mt-4 border-t flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <p className="text-sm text-muted-foreground hidden sm:block">
                    Mostrando {((meta.page - 1) * meta.limit) + 1} a {Math.min(meta.page * meta.limit, meta.total)} de {meta.total}
                  </p>
                  <Select value={String(limit)} onValueChange={v => { setLimit(Number(v)); setPage(1); }}>
                    <SelectTrigger className="w-[110px] h-8 text-xs">
                      <SelectValue placeholder="Itens" />
                    </SelectTrigger>
                    <SelectContent>
                      {[10, 20, 50, 100].map(l => (
                        <SelectItem key={l} value={String(l)}>{l} / pág</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Pagination className="w-auto mx-0">
                  <PaginationContent>
                    <PaginationItem>
                      <PaginationPrevious 
                        onClick={() => setPage(p => Math.max(1, p - 1))} 
                        className={meta.page <= 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                      />
                    </PaginationItem>
                    
                    {Array.from({ length: Math.ceil(meta.total / meta.limit) }).map((_, i) => {
                      const p = i + 1;
                      if (p === 1 || p === Math.ceil(meta.total / meta.limit) || Math.abs(p - meta.page) <= 1) {
                        return (
                          <PaginationItem key={p}>
                            <PaginationLink 
                              isActive={p === meta.page} 
                              onClick={() => setPage(p)}
                              className="cursor-pointer"
                            >
                              {p}
                            </PaginationLink>
                          </PaginationItem>
                        );
                      }
                      if (Math.abs(p - meta.page) === 2) {
                        return <PaginationItem key={p}><PaginationEllipsis /></PaginationItem>;
                      }
                      return null;
                    })}

                    <PaginationItem>
                      <PaginationNext 
                        onClick={() => setPage(p => Math.min(Math.ceil(meta.total / meta.limit), p + 1))}
                        className={meta.page >= Math.ceil(meta.total / meta.limit) ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <FormDialog
        open={showNew}
        onOpenChange={(open) => {
          if (!open) resetForm();
          setShowNew(open);
        }}
        size="lg"
        title={editingId ? 'Editar Investimento' : 'Novo Investimento'}
        description={editingConnected ? 'Posição conectada ao banco' : editingId ? 'Altere as informações do seu investimento' : 'Cadastre um novo investimento'}
        onSubmit={handleSave}
        submitLabel={editingId ? 'Salvar Alterações' : 'Criar Investimento'}
        submitting={createInvestment.isPending || updateInvestment.isPending}
      >
            {editingConnected && (
              <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                Esta posição vem do seu banco (Open Finance): valores, datas e a conta de investimentos são atualizados pela
                sincronização. Aqui você só escolhe se compartilha com a família.
              </p>
            )}
            {!editingConnected && (<>
            <div>
              <Label>Nome *</Label>
              <Input placeholder="Ex: CDB Banco X" className="mt-1" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} />
            </div>
            <div>
              <Label>Tipo</Label>
              <Select value={formData.type} onValueChange={(v: string) => setFormData({ ...formData, type: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {investmentTypes.map(t => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Conta de investimentos *</Label>
              <InvestmentAccountSelect value={formData.accountId} onChange={(account) => setFormData(prev => ({ ...prev, accountId: account.id }))} />
              <p className="mt-1 text-xs text-muted-foreground">
                A instituição do investimento é a da conta escolhida. O valor investido aqui não sai do caixa da conta. Para usar o
                caixa da corretora, crie a posição e faça o aporte pela conta (botão de movimentar da lista), assim o dinheiro não
                conta duas vezes no patrimônio.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Valor Investido (R$) *</Label>
                <Input type="text" inputMode="decimal" placeholder="0,00" className="mt-1" value={formData.amount} onChange={e => setFormData({ ...formData, amount: e.target.value })} />
              </div>
              <div>
                <Label>Valor Atual (R$)</Label>
                <Input type="text" inputMode="decimal" placeholder="0,00" className="mt-1" value={formData.currentValue} onChange={e => setFormData({ ...formData, currentValue: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Data Início</Label>
                <DateInput className="mt-1" value={formData.startDate} onChange={e => setFormData({ ...formData, startDate: e.target.value })} />
              </div>
              <div>
                <Label>Data Vencimento</Label>
                <DateInput className="mt-1" value={formData.endDate} onChange={e => setFormData({ ...formData, endDate: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Taxa (%) </Label>
                <Input type="text" inputMode="decimal" placeholder="0,00" className="mt-1" value={formData.rate} onChange={e => setFormData({ ...formData, rate: e.target.value })} />
              </div>
              <div>
                <Label>Tipo Taxa</Label>
                <Select value={formData.rateType} onValueChange={(v: string) => setFormData({ ...formData, rateType: v })}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {rateTypes.map(r => (
                      <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Status</Label>
              <Select value={formData.status} onValueChange={(v: string) => setFormData({ ...formData, status: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {statusOptions.map(s => (
                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Descrição</Label>
              <Input placeholder="Observações" className="mt-1" value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} />
            </div>
            </>)}
            {canShare && (
              <div className="flex items-start gap-3 rounded-lg border p-3">
                <Switch
                  id="investment-shared"
                  checked={formData.sharedWithFamily}
                  onCheckedChange={(checked) => setFormData({ ...formData, sharedWithFamily: checked })}
                />
                <div>
                  <Label htmlFor="investment-shared">Compartilhar com a família</Label>
                  <p className="text-xs text-muted-foreground">O grupo passa a ver este investimento (somente leitura).</p>
                </div>
              </div>
            )}
      </FormDialog>
      {movementsInvestment && (
        <InvestmentMovementsDialog investment={movementsInvestment} onClose={() => setMovementsTargetId(null)} />
      )}
    </AppLayout>
  );
}
