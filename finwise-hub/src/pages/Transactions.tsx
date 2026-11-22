import { AppLayout } from "@/components/AppLayout";
import { OwnerBadge } from "@/components/OwnerBadge";
import { useDataScope } from "@/hooks/useDataScope";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Stat, StatRow } from "@/components/data/Stat";
import { EmptyState } from "@/components/data/EmptyState";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormDialog } from "@/components/ui/form-dialog";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { ArrowLeftRight, Download, Plus, Repeat, Search, Sparkles, X } from "lucide-react";
import { toast as sonnerToast } from "sonner";
import { formatDate, parseCurrencyInput } from "@/lib/utils";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { chartTheme } from "@/lib/chart-theme";
import { useState, useMemo, useEffect } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { saveBlob } from "@/lib/download";
import { MonthNavigator } from "@/components/data/MonthNavigator";
import { MonthRangePicker } from "@/components/data/MonthRangePicker";
import { MobileSortSelect, SortableHeader } from "@/components/transactions/TransactionSortControls";
import { usePeriod } from "@/hooks/usePeriod";
import { currentPeriod, isBeforePeriod, isSamePeriod, lastSelectablePeriod, periodRangeLabel, type MonthPeriod } from "@/lib/period";
import {
  buildTransactionParams,
  DEFAULT_TRANSACTION_FILTERS,
  parseTransactionFilters,
  type TransactionFilters,
  type TransactionSort,
  type TransactionTypeFilter,
} from "@/lib/transaction-filters";
import { useSearchParams } from "react-router-dom";
import { useExportTransactions, useCreateTransaction, useTransactions, useTransactionsSummary, type TransactionMonthView, useUpdateTransaction, useDeleteTransaction, useApplyCategoryToSimilar, needsReview, EXCLUSION_REASON_LABEL } from "@/hooks/useTransactions";
import { useFlatCategories } from "@/hooks/useUserCategories";
import { TransferSuggestionsDialog } from "@/components/transactions/TransferSuggestionsDialog";
import { useTransferSuggestions } from "@/hooks/useTransferSuggestions";
import { TransferDialog } from "@/components/transactions/TransferDialog";
import { NewTransactionDialog } from "@/components/transactions/NewTransactionDialog";
import { RecurringDialog } from "@/components/transactions/RecurringDialog";
import { TransactionRowActions } from "@/components/transactions/TransactionRowActions";
import { TransactionsLimitHint } from "@/components/settings/PlanUsageMeter";
import { TransactionCard } from "@/components/transactions/TransactionCard";
import { TransactionBatchBar } from "@/components/transactions/TransactionBatchBar";
import { statusBadgeLabel, statusBadgeTitle, type DisplayTransaction } from "@/components/transactions/display-transaction";
import { accountOptionLabel, connectedAccountRefusal, isConnectedAccount, manualEntryAccountLabel, useAccounts, useOwnAccounts } from "@/hooks/useAccounts";
import { useToast } from "@/hooks/use-toast";
import { usePlanLimitToast } from "@/hooks/usePlanLimitToast";
import { Transaction as DbTransaction } from "@/hooks/useTransactions";

// Unified shape used by UI
function toDisplay(tx: DbTransaction): DisplayTransaction {
  return {
    id: tx.id,
    userId: tx.userId,
    date: tx.transactionDate,
    description: tx.description,
    category: tx.category,
    categoryId: tx.categoryId,
    subCategory: tx.subCategory || null,
    subCategoryId: tx.subCategoryId,
    type: tx.type,
    amount: tx.amount,
    account: tx.account ?? '',
    accountType: tx.accountType,
    accountId: tx.accountId ?? undefined,
    status: (tx.status === 'review' ? 'review' : tx.status) as DisplayTransaction['status'],
    connected: tx.source === 'open_finance',
    excludedFromTotals: tx.excludedFromTotals ?? false,
    exclusionReason: tx.exclusionReason ?? null,
    isTransfer: Boolean(tx.transferGroupId),
    isGoalContribution: Boolean(tx.goalContributionId),
    isInvestmentMovement: tx.exclusionReason === 'investment',
    installment: tx.installmentNumber && tx.installmentsTotal ? `${tx.installmentNumber}/${tx.installmentsTotal}` : null,
    needsReview: needsReview(tx),
  };
}

function EditTransactionDrawer({ transaction, open, onClose }: {
  transaction: DisplayTransaction | null; open: boolean; onClose: () => void;
}) {
  const updateTx = useUpdateTransaction();
  const applySimilar = useApplyCategoryToSimilar();
  const showPlanLimit = usePlanLimitToast();
  const { data: cats = [] } = useFlatCategories();
  const { data: accounts = [] } = useOwnAccounts();
  const { toast } = useToast();
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [category, setCategory] = useState('');
  const [subCategory, setSubCategory] = useState('');
  const [date, setDate] = useState('');
  const [accountId, setAccountId] = useState('');
  const [status, setStatus] = useState<'confirmed' | 'pending' | 'review'>('confirmed');
  const [excludedFromTotals, setExcludedFromTotals] = useState(false);
  const connected = transaction?.connected ?? false;

  useEffect(() => {
    if (transaction) {
      setExcludedFromTotals(transaction.excludedFromTotals);
      setDesc(transaction.description);
      setAmount(String(transaction.amount).replace('.', ','));
      setType(transaction.type);
      setCategory(transaction.categoryId || transaction.category);
      setSubCategory(transaction.subCategoryId || transaction.subCategory || '');
      setDate(transaction.date.slice(0, 10));
      setAccountId(transaction.accountId || '');
      setStatus(transaction.status === 'review' ? 'review' : transaction.status === 'pending' ? 'pending' : 'confirmed');
    }
  }, [transaction]);

  const handleSave = async () => {
    if (!desc || !amount || !category) {
      toast({ title: "Preencha todos os campos obrigatórios", variant: "destructive" });
      return;
    }
    const parsedAmount = parseCurrencyInput(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      toast({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
      return;
    }
    try {
      const catObj = cats.find(c => c.id === category);
      const subCatObj = cats.find(c => c.id === subCategory);
      const transactionId = transaction!.id;
      const categoryChanged = category !== (transaction!.categoryId || transaction!.category)
        || subCategory !== (transaction!.subCategoryId || transaction!.subCategory || '');
      const result = await updateTx.mutateAsync({
        id: transactionId,
        ...(connected ? { excludedFromTotals } : {}),
        description: desc,
        amount: parsedAmount,
        type,
        // So reenvia a categoria se ela mudou: editar valor ou data nao pode virar "confirmacao"
        // de uma sugestao da IA nem criar regra para o estabelecimento.
        ...(categoryChanged ? {
          categoryId: category,
          category: catObj?.name || category,
          subCategoryId: subCategory || undefined,
          subCategory: subCatObj?.name || subCategory || null,
        } : {}),
        transactionDate: date,
        accountId: accountId || null,
        status,
      });
      toast({ title: "Transação atualizada com sucesso!" });
      offerApplyToSimilar(transactionId, desc, result?.similarCount ?? 0);
      onClose();
    } catch (error) {
      // Mover para um mês com a cota cheia devolve 402: mostra o aviso do plano (BIL-04).
      if (showPlanLimit(error)) return;
      const refusal = connectedAccountRefusal(error);
      toast(refusal
        ? { title: "Esta conta não aceita lançamento manual", description: refusal, variant: "destructive" }
        : { title: "Erro ao atualizar transação", variant: "destructive" });
    }
  };

  // A categoria escolhida já foi memorizada para este estabelecimento; as transações
  // parecidas só mudam se você confirmar.
  const offerApplyToSimilar = (id: string, name: string, similarCount: number) => {
    if (similarCount <= 0) return;

    sonnerToast(`Lembraremos esta categoria para "${name}"`, {
      description: similarCount === 1
        ? 'Há 1 transação parecida com outra categoria.'
        : `Há ${similarCount} transações parecidas com outra categoria.`,
      duration: 12000,
      action: {
        label: similarCount === 1 ? 'Aplicar à outra' : `Aplicar às outras ${similarCount}`,
        onClick: () => {
          applySimilar.mutateAsync(id).then(
            ({ updated }) => sonnerToast.success(updated === 1 ? '1 transação atualizada.' : `${updated} transações atualizadas.`),
            // Aplicar às parecidas exige o plano com IA: no gratuito o motivo é o plano, não uma falha.
            (error) => { if (!showPlanLimit(error)) sonnerToast.error('Não foi possível aplicar às transações parecidas.'); },
          );
        },
      },
    });
  };

  if (!transaction) return null;

  return (
    <FormDialog
      open={open}
      onOpenChange={onClose}
      title="Editar Transação"
      description="Atualize as informações da movimentação"
      onSubmit={handleSave}
      submitLabel="Salvar Alterações"
      submitting={updateTx.isPending}
    >
          <div>
            <Label>Descrição *</Label>
            <Input placeholder="Ex: Supermercado" className="mt-1" value={desc} maxLength={255} disabled={connected} onChange={e => setDesc(e.target.value)} />
          </div>
          <div>
            <Label>Valor (R$) *</Label>
            <Input type="text" inputMode="decimal" placeholder="0,00" className="mt-1" value={amount} disabled={connected} onChange={e => setAmount(e.target.value)} />
          </div>
          <div>
            <Label>Tipo</Label>
            <Select value={type} disabled={connected} onValueChange={v => setType(v as 'income' | 'expense')}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="income">Receita</SelectItem>
                <SelectItem value="expense">Despesa</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Categoria *</Label>
            <Select value={category} onValueChange={v => { if (!v || v === category) return; setCategory(v); setSubCategory(''); }}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                {cats.filter(c => !c.parentId).map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Subcategoria</Label>
            <Select value={subCategory} onValueChange={v => { if (v) setSubCategory(v); }}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                {cats
                  .filter(c => c.parentId === category)
                  .map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Data</Label>
            <DateInput className="mt-1" value={date} disabled={connected} onChange={e => setDate(e.target.value)} />
          </div>
          <div>
            <Label>Conta</Label>
            <Select value={accountId} disabled={connected} onValueChange={setAccountId}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                {accounts.map(a => (
                  // A conta atual segue escolhível (lançamento antigo, de antes da conta ser conectada); trocar para outra conectada, não (TX-06).
                  <SelectItem key={a.id} value={a.id} disabled={isConnectedAccount(a) && a.id !== transaction?.accountId}>
                    {manualEntryAccountLabel(a)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Status</Label>
            <Select value={status} disabled={connected} onValueChange={v => setStatus(v as 'confirmed' | 'pending' | 'review')}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="confirmed">Confirmada</SelectItem>
                <SelectItem value="pending">Pendente</SelectItem>
                <SelectItem value="review">Em revisão</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {connected && (
            <div className="flex items-start gap-3 rounded-lg border p-3">
              <Switch
                id="tx-excluded"
                aria-label="Não contar nos totais"
                checked={excludedFromTotals}
                onCheckedChange={setExcludedFromTotals}
              />
              <div>
                <Label htmlFor="tx-excluded">Não contar nos totais</Label>
                <p className="text-xs text-muted-foreground">
                  Use para pagamento de fatura e transferência entre suas contas.
                </p>
              </div>
            </div>
          )}
    </FormDialog>
  );
}

export default function Transactions() {
  const formatCurrency = useFormatCurrency();
  const deleteTx = useDeleteTransaction();
  const createTx = useCreateTransaction();
  const showPlanLimit = usePlanLimitToast();
  const { toast } = useToast();
  // Os filtros e o período vivem na URL (ver lib/transaction-filters): links de outras telas abrem
  // a lista já filtrada, e a visão pode ser compartilhada ou favoritada.
  const [searchParams, setSearchParams] = useSearchParams();
  const parsed = useMemo(() => parseTransactionFilters(searchParams), [searchParams]);
  const filters = parsed.filters;
  // A ordenação da tabela não é filtro: "Limpar filtros", mês e filtros novos não a desfazem.
  const sort = parsed.sort;
  const search = filters.search;
  const categoryFilter = filters.category;
  const subCategoryFilter = filters.subCategory;
  const accountFilter = filters.account;
  const typeFilter = filters.type;
  const onlyReview = filters.onlyReview;
  const debouncedSearch = useDebouncedValue(search.trim());
  const activeSearch = search.trim() === '' ? '' : debouncedSearch;
  const [selectedTx, setSelectedTx] = useState<DisplayTransaction | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [showRecurring, setShowRecurring] = useState(false);
  // Período compartilhado com as outras telas; a URL, quando traz um, manda. "Ano todo" é só desta.
  // Só esta tela olha meses futuros (parcelas do cartão a vencer): as outras não navegam até lá, então
  // um mês futuro fica na URL e nunca entra no período compartilhado.
  const { period: sharedPeriod, setPeriod } = usePeriod();
  const lastPeriod = lastSelectablePeriod();
  const isFuturePeriod = (candidate: MonthPeriod) => isBeforePeriod(currentPeriod(), candidate);
  const wholeYear = parsed.wholeYear;
  const period = { month: parsed.month ?? sharedPeriod.month, year: parsed.year ?? sharedPeriod.year };
  const selectedMonth = wholeYear ? 'all' : String(period.month);
  const selectedYear = String(period.year);
  // Período de vários meses ("jan/2026 a mar/2026"): `period` é o início e isto, o fim. Só vem da URL.
  const endPeriod: MonthPeriod | undefined =
    parsed.endMonth !== undefined && parsed.endYear !== undefined ? { month: parsed.endMonth, year: parsed.endYear } : undefined;
  const selectedEndMonth = endPeriod ? String(endPeriod.month) : undefined;
  const selectedEndYear = endPeriod ? String(endPeriod.year) : undefined;
  const [monthViewChoice, setMonthViewChoice] = useState<TransactionMonthView>('purchase');

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  // Uma única porta de saída para qualquer mudança de filtro ou período: atualiza a URL (sem empilhar
  // histórico), mantém o período compartilhado em dia e volta para a página 1.
  const commit = (next: { filters?: TransactionFilters; period?: MonthPeriod; wholeYear?: boolean; endPeriod?: MonthPeriod; sort?: TransactionSort }) => {
    const nextPeriod = next.period ?? period;
    // Trocar de mês ou ir para o "Ano todo" desfaz o período de vários meses; mudar só um filtro, não.
    const keepsRange = next.period === undefined && next.wholeYear === undefined;
    const nextEnd = next.endPeriod ?? (keepsRange ? endPeriod : undefined);
    if (!isSamePeriod(nextPeriod, sharedPeriod) && !isFuturePeriod(nextPeriod)) setPeriod(nextPeriod);
    setSearchParams(buildTransactionParams(next.filters ?? filters, nextPeriod, next.wholeYear ?? wholeYear, new Date(), nextEnd, next.sort ?? sort), { replace: true });
    setPage(1);
  };
  // Um link para esta página com a página já aberta, ou um período vindo na URL, vale na hora.
  useEffect(() => {
    if (parsed.year !== undefined && !isSamePeriod(period, sharedPeriod) && !isFuturePeriod(period)) setPeriod(period);
  }, [parsed.month, parsed.year]); // eslint-disable-line react-hooks/exhaustive-deps
  const urlParamsKey = searchParams.toString();
  useEffect(() => { setPage(1); }, [urlParamsKey]);
  // Chegando de outra tela num mês que não é o atual, a URL passa a dizer qual é.
  useEffect(() => {
    if (parsed.year === undefined && !isSamePeriod(sharedPeriod, currentPeriod())) {
      setSearchParams(buildTransactionParams(filters, sharedPeriod, false, new Date(), undefined, sort), { replace: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const updateTx = useUpdateTransaction();
  const exportTransactions = useExportTransactions();
  const isMobile = useIsMobile();

  const { data: backendCategories = [] } = useFlatCategories();
  const { data: accounts = [] } = useAccounts();
  const { data: ownAccounts = [] } = useOwnAccounts();
  const { isReadOnly, scope } = useDataScope();
  const { data: transferSuggestions, isLoading: suggestionsLoading } = useTransferSuggestions();
  const [showSuggestions, setShowSuggestions] = useState(false);
  // Conta por saída: um caso ambíguo (uma saída, várias entradas candidatas) é uma possível transferência só.
  const suggestionCount =
    scope === 'self' && !suggestionsLoading
      ? new Set((transferSuggestions ?? []).map((suggestion) => suggestion.expense.id)).size
      : 0;
  // A escolha "por fatura" só vale com um cartão de crédito selecionado; sem ele o mês é o da compra.
  const cardSelected = accounts.find(a => a.id === accountFilter)?.type === 'credit_card';
  const monthView: TransactionMonthView = cardSelected ? monthViewChoice : 'purchase';
  const { data: dbTransactionsResponse, isLoading, isPlaceholderData, isError: listError, refetch: refetchList } = useTransactions(selectedMonth, selectedYear, page, limit, categoryFilter, typeFilter, activeSearch, subCategoryFilter, accountFilter, onlyReview, monthView, selectedEndMonth, selectedEndYear, sort);
  const { data: summaryResponse, isLoading: summaryLoading } = useTransactionsSummary(selectedMonth, selectedYear, categoryFilter, typeFilter, activeSearch, subCategoryFilter, accountFilter, monthView, selectedEndMonth, selectedEndYear, onlyReview);

  const loading = isLoading || summaryLoading;
  const filtersActive = search.trim() !== '' || categoryFilter !== 'all' || subCategoryFilter !== 'all'
    || accountFilter !== 'all' || typeFilter !== 'all' || onlyReview;
  // O período (mês, ano ou vários meses) não é filtro: fica como está.
  const clearFilters = () => commit({ filters: DEFAULT_TRANSACTION_FILTERS });
  const reviewCount = summaryResponse?.needsReviewCount ?? 0;

  const dbTransactions = dbTransactionsResponse?.data;
  const meta = dbTransactionsResponse?.meta;

  const allTransactions: DisplayTransaction[] = useMemo(() => {
    return dbTransactions?.map(toDisplay) ?? [];
  }, [dbTransactions]);

  const filtered = allTransactions;
  // Seleção para as ações em lote (só na tabela). Vale para o que está na tela: mudar página, filtro,
  // período ou visão a descarta. Linhas de outro membro da família são só de leitura e não entram.
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  useEffect(() => { setSelectedIds([]); }, [page, limit, urlParamsKey, monthViewChoice]);
  const selectableIds = filtered.filter(tx => !isReadOnly(tx.userId)).map(tx => tx.id);
  const allSelected = selectableIds.length > 0 && selectableIds.every(id => selectedIds.includes(id));
  const toggleOne = (id: string, checked: boolean) =>
    setSelectedIds(current => (checked ? [...current, id] : current.filter(selected => selected !== id)));

  const summary = useMemo(() => {
    if (summaryResponse) return summaryResponse;

    const expenses = filtered.filter(tx => tx.type === 'expense');
    const income = filtered.filter(tx => tx.type === 'income');

    const totalExpenses = expenses.reduce((acc, tx) => acc + tx.amount, 0);
    const totalIncome = income.reduce((acc, tx) => acc + tx.amount, 0);

    const categoryBreakdown = expenses.reduce((acc, tx) => {
      acc[tx.category] = (acc[tx.category] || 0) + tx.amount;
      return acc;
    }, {} as Record<string, number>);

    return {
      totalExpenses,
      totalIncome,
      balance: totalIncome - totalExpenses,
      categoryBreakdown: Object.entries(categoryBreakdown)
        .map(([name, total]) => ({ name, total }))
        .sort((a, b) => b.total - a.total)
    };
  }, [filtered, summaryResponse]);


  // Confirmar = reenviar a mesma categoria: vira escolha sua e a IA aprende com ela.
  const handleConfirmCategory = async (tx: DisplayTransaction) => {
    try {
      await updateTx.mutateAsync({ id: tx.id, categoryId: tx.categoryId, subCategoryId: tx.subCategoryId });
      toast({ title: "Categoria confirmada" });
    } catch {
      toast({ title: "Erro ao confirmar categoria", variant: "destructive" });
    }
  };

  // Exporta o que a lista mostra: mesmos filtros (inclusive a fila "A revisar", que segue o período).
  const handleExport = async () => {
    try {
      const file = await exportTransactions.mutateAsync({
        month: selectedMonth,
        year: selectedYear,
        endMonth: selectedEndMonth,
        endYear: selectedEndYear,
        category: categoryFilter,
        type: typeFilter,
        search: activeSearch,
        subCategory: subCategoryFilter,
        accountId: accountFilter,
        onlyNeedsReview: onlyReview,
        view: monthView,
        sort,
      });
      saveBlob(file.blob, file.filename);
      if (file.truncated) {
        toast({
          title: "Exportação incompleta",
          description: "Há mais transações do que cabem em um arquivo (50.000). Filtre por período e exporte de novo para pegar o resto.",
          variant: "destructive",
        });
      } else {
        toast({ title: "Exportação pronta", description: "O arquivo CSV foi baixado e abre direto no Excel." });
      }
    } catch {
      toast({ title: "Não foi possível exportar", description: "Tente novamente em instantes.", variant: "destructive" });
    }
  };

  // Lança de novo uma transação excluída (com outro id): descrição, valor, tipo, categoria, data, conta e status.
  const restore = async (tx: DisplayTransaction) => {
    try {
      await createTx.mutateAsync({
        description: tx.description,
        amount: tx.amount,
        type: tx.type,
        categoryId: tx.categoryId,
        subCategoryId: tx.subCategoryId,
        // A lista traz a data em ISO completo; a API so aceita AAAA-MM-DD.
        transactionDate: tx.date.slice(0, 10),
        accountId: tx.accountId ?? null,
        status: tx.status,
      } as never);
      toast({ title: "Transação restaurada" });
    } catch (error) {
      // O limite do plano pode ter sido ocupado por outro lançamento enquanto isso.
      if (showPlanLimit(error)) return;
      // Lançamento antigo numa conta que depois foi conectada ao banco: o servidor recusa lançar de novo (TX-06).
      toast({ title: "Não foi possível restaurar", description: connectedAccountRefusal(error) ?? "Lance a transação de novo.", variant: "destructive" });
    }
  };

  // Só um lançamento simples volta só com os campos: transferência, aporte em meta ou em investimento e
  // lançamento do banco têm vínculos (outra ponta, meta, posição) que o "Desfazer" não recria, e o que está
  // fora dos totais (ex.: ajuste de saldo) voltaria contando neles. Em conta conectada ao banco (linha da
  // conciliação, ou lançamento manual antigo de antes da conexão) o servidor recusaria lançar de novo (TX-06).
  const canRestore = (tx: DisplayTransaction) =>
    !tx.connected && !tx.isTransfer && !tx.isGoalContribution && !tx.isInvestmentMovement && !tx.excludedFromTotals &&
    !ownAccounts.some(a => a.id === tx.accountId && isConnectedAccount(a));

  const handleDelete = async (id: string) => {
    const tx = filtered.find(item => item.id === id);
    try {
      await deleteTx.mutateAsync(id);
    } catch {
      toast({ title: "Erro ao excluir transação", variant: "destructive" });
      return;
    }
    toast({
      title: "Transação excluída com sucesso!",
      ...(tx && canRestore(tx) ? { action: { label: "Desfazer", onClick: () => { void restore(tx); } } } : {}),
    });
  };

  return (
    <AppLayout title="Transações" subtitle="Gerencie suas movimentações financeiras">
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Buscar transações..." value={search} onChange={e => commit({ filters: { ...filters, search: e.target.value } })} className="pl-9" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={handleExport} disabled={exportTransactions.isPending} className="gap-2">
                <Download className="h-4 w-4" /> {exportTransactions.isPending ? 'Exportando...' : 'Exportar CSV'}
              </Button>
              <Button variant="outline" onClick={() => setShowRecurring(true)} className="gap-2">
                <Repeat className="h-4 w-4" /> Fixos e parcelas
              </Button>
              <Button variant="outline" onClick={() => setShowTransfer(true)} className="gap-2">
                <ArrowLeftRight className="h-4 w-4" /> Transferir
              </Button>
              <Button onClick={() => setShowNew(true)} className="gap-2">
                <Plus className="h-4 w-4" /> Nova Transação
              </Button>
            </div>
          </div>

          <TransactionsLimitHint />

          {suggestionCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted px-3 py-2 text-sm text-foreground">
              <span>
                {suggestionCount === 1
                  ? '1 possível transferência entre suas contas'
                  : `${suggestionCount} possíveis transferências entre suas contas`}
              </span>
              <Button variant="outline" size="sm" onClick={() => setShowSuggestions(true)}>Revisar</Button>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {endPeriod ? (
              <div className="flex items-center gap-1" role="group" aria-label="Período">
                <span className="min-w-[11rem] text-center text-sm font-medium text-foreground" aria-live="polite">
                  {periodRangeLabel(period, endPeriod)}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  aria-label="Voltar para um mês só"
                  onClick={() => commit({ period })}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <MonthNavigator period={period} onChange={p => commit({ period: p })} yearMode={wholeYear} maxPeriod={lastPeriod} />
            )}
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-[13px] text-muted-foreground"
              onClick={() => commit({ wholeYear: !wholeYear })}
            >
              {wholeYear ? 'Por mês' : 'Ano todo'}
            </Button>
            <MonthRangePicker
              start={period}
              end={endPeriod}
              maxPeriod={lastPeriod}
              onApply={(start, end) => commit(isSamePeriod(start, end) ? { period: start, wholeYear: false } : { period: start, endPeriod: end, wholeYear: false })}
            />

            <Select
              value={categoryFilter}
              onValueChange={v => commit({ filters: { ...filters, category: v, subCategory: 'all' } })}
            >
              <SelectTrigger className="h-8 w-[160px] text-[13px]">
                <SelectValue placeholder="Categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas categorias</SelectItem>
                {backendCategories.filter(c => !c.parentId).map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={subCategoryFilter} onValueChange={v => commit({ filters: { ...filters, subCategory: v } })}>
              <SelectTrigger className="h-8 w-[170px] text-[13px]"><SelectValue placeholder="Subcategoria" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas subcategorias</SelectItem>
                {(categoryFilter === 'all'
                  ? backendCategories.filter(c => !!c.parentId)
                  : backendCategories.filter(c => c.parentId === categoryFilter)
                ).map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={accountFilter} onValueChange={v => commit({ filters: { ...filters, account: v } })}>
              <SelectTrigger className="h-8 w-auto min-w-[140px] max-w-[260px] text-[13px]"><SelectValue placeholder="Conta" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas contas</SelectItem>
                {accounts.map(a => (
                  <SelectItem key={a.id} value={a.id}>{accountOptionLabel(a)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {cardSelected && (
              <Select value={monthViewChoice} onValueChange={v => { setMonthViewChoice(v as TransactionMonthView); setPage(1); }}>
                <SelectTrigger className="h-8 w-auto min-w-[150px] text-[13px]" aria-label="Mês por"><SelectValue placeholder="Mês por" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="purchase">Mês por data da compra</SelectItem>
                  <SelectItem value="invoice">Mês por fatura</SelectItem>
                </SelectContent>
              </Select>
            )}
            {isMobile && <MobileSortSelect sort={sort} onSort={s => commit({ sort: s })} />}
            <Select value={typeFilter} onValueChange={v => commit({ filters: { ...filters, type: v as TransactionTypeFilter } })}>
              <SelectTrigger className="h-8 w-[120px] text-[13px]"><SelectValue placeholder="Tipo" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="income">Receitas</SelectItem>
                <SelectItem value="expense">Despesas</SelectItem>
              </SelectContent>
            </Select>
            {(reviewCount > 0 || onlyReview) && (
              <Button
                variant={onlyReview ? 'default' : 'outline'}
                size="sm"
                className="h-8 gap-1.5 text-[13px]"
                aria-pressed={onlyReview}
                onClick={() => commit({ filters: { ...filters, onlyReview: !onlyReview } })}
              >
                <Sparkles className="h-3.5 w-3.5" />
                A revisar{reviewCount > 0 ? ` (${reviewCount})` : ''}
              </Button>
            )}
            {filtersActive && (
              <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-[13px] text-muted-foreground" onClick={clearFilters}>
                <X className="h-3.5 w-3.5" /> Limpar filtros
              </Button>
            )}
          </div>
        </div>

        <StatRow>
          {monthView === 'invoice' && summaryResponse?.invoiceTotal !== undefined ? (
            <Stat label={endPeriod ? "Total das faturas" : "Total da fatura"} value={formatCurrency(summaryResponse.invoiceTotal)} loading={loading} />
          ) : (
            <Stat
              label="Saldo do período"
              value={formatCurrency(summary.balance)}
              tone={summary.balance > 0 ? 'positive' : summary.balance < 0 ? 'negative' : 'default'}
              loading={loading}
            />
          )}
          <Stat label="Total Recebido" value={formatCurrency(summary.totalIncome)} tone="positive" loading={loading} />
          <Stat label="Total Gasto" value={formatCurrency(summary.totalExpenses)} tone="negative" loading={loading} />
        </StatRow>

        {/* Temporário: o banco nem sempre manda todas as linhas da fatura (ex.: parcelas de compras antigas). */}
        {monthView === 'invoice' && summaryResponse?.invoiceDifference !== undefined && summaryResponse.invoiceBankTotal !== undefined && (
          <p role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px] text-foreground">
            O banco informa <strong>{formatCurrency(summaryResponse.invoiceBankTotal)}</strong> para {endPeriod ? 'estas faturas' : 'esta fatura'}, mas as transações listadas somam{' '}
            <strong>{formatCurrency(summaryResponse.invoiceTotal ?? 0)}</strong>.{' '}
            {summaryResponse.invoiceDifference > 0
              ? `${formatCurrency(summaryResponse.invoiceDifference)} da fatura não estão nas transações (o banco não enviou essas linhas, como parcelas de compras antigas).`
              : `As transações somam ${formatCurrency(Math.abs(summaryResponse.invoiceDifference))} a mais que o total do banco.`}
          </p>
        )}

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Gastos por categoria</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-[180px] w-full" />
            ) : summary.categoryBreakdown.length === 0 ? (
              <EmptyState title="Sem gastos no período" className="py-6" />
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(180, summary.categoryBreakdown.length * 38)}>
                <BarChart
                  layout="vertical"
                  data={summary.categoryBreakdown}
                  margin={{ top: 0, right: 16, left: 8, bottom: 0 }}
                >
                  <CartesianGrid horizontal={false} stroke={chartTheme.grid} />
                  <XAxis
                    type="number"
                    tickFormatter={v => formatCurrency(v)}
                    tick={chartTheme.tick}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    tick={{ ...chartTheme.tick, fill: 'hsl(var(--foreground))' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: chartTheme.cursor }}
                    formatter={(value: number) => [formatCurrency(value), 'Total']}
                    contentStyle={{
                      background: 'hsl(var(--popover))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  {/* Categorias são nominais: todas as barras na mesma cor (a da série "Saídas"). */}
                  <Bar dataKey="total" fill={chartTheme.series[1]} radius={[0, 4, 4, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <TransactionBatchBar ids={selectedIds} onClear={() => setSelectedIds([])} />

        <Card className={isPlaceholderData ? 'opacity-60 transition-opacity' : undefined} aria-busy={isPlaceholderData || undefined}>
          <CardContent className="p-0">
            {isMobile ? (
              <ul aria-label="Transações">
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <li key={i} className="border-b px-4 py-3"><Skeleton className="h-10 w-full" /></li>
                  ))
                ) : listError ? (
                  <li><QueryErrorState title="Não foi possível carregar as transações" onRetry={() => refetchList()} /></li>
                ) : filtered.length === 0 ? (
                  <li><EmptyState title="Nenhuma transação encontrada" description="Ajuste os filtros ou cadastre uma nova transação." /></li>
                ) : (
                  filtered.map(tx => (
                    <TransactionCard
                      key={tx.id}
                      tx={tx}
                      onOpen={setSelectedTx}
                      onConfirm={handleConfirmCategory}
                      onDelete={handleDelete}
                    />
                  ))
                )}
              </ul>
            ) : (
            <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="w-10 px-4 py-3 text-left">
                        {selectableIds.length > 0 && (
                          <Checkbox
                            aria-label="Selecionar todas desta página"
                            checked={allSelected ? true : selectedIds.length > 0 ? 'indeterminate' : false}
                            onCheckedChange={checked => setSelectedIds(checked === true ? selectableIds : [])}
                          />
                        )}
                      </th>
                      <SortableHeader label="Data" field="date" sort={sort} onSort={s => commit({ sort: s })} />
                      <SortableHeader label="Descrição" field="description" sort={sort} onSort={s => commit({ sort: s })} />
                      <SortableHeader label="Categoria" field="category" sort={sort} onSort={s => commit({ sort: s })} />
                      <SortableHeader label="Conta" field="account" sort={sort} onSort={s => commit({ sort: s })} />
                      <SortableHeader label="Valor" field="amount" sort={sort} onSort={s => commit({ sort: s })} align="right" />
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      Array.from({ length: 6 }).map((_, i) => (
                        <tr key={i} className="border-b">
                          {Array.from({ length: 7 }).map((_, j) => (
                            <td key={j} className="px-4 py-3"><Skeleton className="h-4 w-full" /></td>
                          ))}
                        </tr>
                      ))
                    ) : listError ? (
                      <tr><td colSpan={7}><QueryErrorState title="Não foi possível carregar as transações" onRetry={() => refetchList()} /></td></tr>
                    ) : filtered.length === 0 ? (
                      <tr><td colSpan={7}><EmptyState title="Nenhuma transação encontrada" description="Ajuste os filtros ou cadastre uma nova transação." /></td></tr>
                    ) : (
                      filtered.map(tx => (
                        <tr
                          key={tx.id}
                          className={`border-b last:border-0 hover:bg-muted/50 transition-colors group ${isReadOnly(tx.userId) || tx.isTransfer ? '' : 'cursor-pointer'}`}
                          onClick={() => { if (!isReadOnly(tx.userId) && !tx.isTransfer) setSelectedTx(tx); }}
                        >
                          <td className="w-10 px-4 py-3" onClick={e => e.stopPropagation()}>
                            {!isReadOnly(tx.userId) && (
                              <Checkbox
                                aria-label={`Selecionar ${tx.description}`}
                                checked={selectedIds.includes(tx.id)}
                                onCheckedChange={checked => toggleOne(tx.id, checked === true)}
                              />
                            )}
                          </td>
                          <td className="num whitespace-nowrap px-4 py-3 text-sm text-muted-foreground">{formatDate(tx.date)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-foreground">{tx.description}</span>
                              <OwnerBadge userId={tx.userId} />
                              {tx.isGoalContribution
                                ? <Badge variant="neutral">Aporte em meta</Badge>
                                : tx.isTransfer && <Badge variant="neutral">Transferência</Badge>}
                              {tx.exclusionReason && tx.excludedFromTotals && <Badge variant="neutral" title="Fora dos totais">{EXCLUSION_REASON_LABEL[tx.exclusionReason]}</Badge>}
                              {tx.installment && <Badge variant="neutral" aria-label={`Parcela ${tx.installment}`}>{tx.installment}</Badge>}
                              {tx.status !== 'confirmed' && (
                                <Badge variant={tx.status === 'pending' ? 'neutral' : 'warning'} title={statusBadgeTitle(tx)}>
                                  {statusBadgeLabel(tx)}
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-sm text-foreground">{tx.category}</span>
                            {tx.subCategory && <span className="block text-xs text-muted-foreground">{tx.subCategory}</span>}
                            {tx.needsReview && <Badge variant="warning" className="mt-1">Sugestão da IA</Badge>}
                          </td>
                          <td className="px-4 py-3 text-sm text-muted-foreground">{accountOptionLabel({ name: tx.account, type: tx.accountType }) || '-'}</td>
                          <td className="num whitespace-nowrap px-4 py-3 text-right">
                            <span className={`text-sm font-medium ${tx.isTransfer ? 'text-foreground' : tx.type === 'income' ? 'text-positive' : 'text-negative'}`}>
                              {tx.type === 'income' ? '+' : '−'}{formatCurrency(tx.amount)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {!isReadOnly(tx.userId) && (
                              <TransactionRowActions
                                tx={tx}
                                onConfirm={handleConfirmCategory}
                                onEdit={setSelectedTx}
                                onDelete={handleDelete}
                              />
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {meta && meta.total > 0 && (
              <div className="px-4 py-3 border-t flex items-center justify-between">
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
                      // Display simple pagination logic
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

      <EditTransactionDrawer transaction={selectedTx} open={!!selectedTx} onClose={() => setSelectedTx(null)} />
      <NewTransactionDialog open={showNew} onClose={() => setShowNew(false)} />
      <TransferSuggestionsDialog open={showSuggestions} onClose={() => setShowSuggestions(false)} />
      <TransferDialog open={showTransfer} onClose={() => setShowTransfer(false)} />
      <RecurringDialog open={showRecurring} onClose={() => setShowRecurring(false)} />
    </AppLayout>
  );
}
