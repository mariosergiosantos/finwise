import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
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
import { Plus, Search, Filter, ArrowUpRight, ArrowDownRight, Pencil, Check } from "lucide-react";
import { transactions as mockTransactions, categories, formatCurrency, formatDate } from "@/lib/mock-data";
import { useState, useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useTransactions, useTransactionsSummary, useCreateTransaction, useUpdateTransaction, useDeleteTransaction } from "@/hooks/useTransactions";
import { useToast } from "@/hooks/use-toast";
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
import { Trash2 } from "lucide-react";
import { Transaction as DbTransaction } from "@/hooks/useTransactions";

// Unified shape used by UI
interface DisplayTransaction {
  id: string;
  date: string;
  description: string;
  category: string;
  subCategory: string | null;
  type: 'income' | 'expense';
  amount: number;
  account: string;
  status: 'confirmed' | 'pending' | 'review';
}

function toDisplay(tx: DbTransaction): DisplayTransaction {
  return {
    id: tx.id,
    date: tx.transactionDate,
    description: tx.description,
    category: tx.category,
    subCategory: tx.subCategory || null,
    type: tx.type,
    amount: tx.amount,
    account: tx.account || '',
    status: tx.status === 'review' ? 'review' : tx.status,
  };
}

function TransactionDetailPanel({ transaction, open, onClose }: {
  transaction: DisplayTransaction | null; open: boolean; onClose: () => void;
}) {
  if (!transaction) return null;
  return (
    <Sheet open={open} onOpenChange={onClose}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle className="font-heading">Detalhes da Transação</SheetTitle>
          <SheetDescription>Informações completas da movimentação</SheetDescription>
        </SheetHeader>
        <div className="mt-6 space-y-4">
          <div className="p-4 rounded-lg bg-secondary/50">
            <p className={`text-2xl font-heading font-bold ${transaction.type === 'income' ? 'text-positive' : 'text-negative'}`}>
              {transaction.type === 'income' ? '+' : '-'}{formatCurrency(transaction.amount)}
            </p>
          </div>
          {[
            ['Descrição', transaction.description],
            ['Categoria', transaction.category],
            ['Subcategoria', transaction.subCategory || 'Geral'],
            ['Data', formatDate(transaction.date)],
            ['Conta', transaction.account],
            ['Status', transaction.status === 'confirmed' ? 'Confirmada' : transaction.status === 'pending' ? 'Pendente' : 'Em revisão'],
          ].map(([label, value]) => (
            <div key={label as string}>
              <Label className="text-xs text-muted-foreground">{label}</Label>
              <p className="text-sm font-medium text-foreground">{value}</p>
            </div>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function NewTransactionDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const createTx = useCreateTransaction();
  const { toast } = useToast();
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [category, setCategory] = useState('');
  const [subCategory, setSubCategory] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [account, setAccount] = useState('');

  const handleSave = async () => {
    if (!desc || !amount || !category) {
      toast({ title: "Preencha todos os campos obrigatórios", variant: "destructive" });
      return;
    }
    if (!user) {
      toast({ title: "Faça login para salvar transações", variant: "destructive" });
      return;
    }
    try {
      await createTx.mutateAsync({
        description: desc,
        amount: parseFloat(amount.replace(',', '.')),
        type,
        category,
        subCategory: subCategory || null,
        transactionDate: date,
        account: account || null,
        status: 'confirmed',
      });
      toast({ title: "Transação salva com sucesso!" });
      setDesc(''); setAmount(''); setCategory(''); setSubCategory(''); setAccount('');
      onClose();
    } catch {
      toast({ title: "Erro ao salvar transação", variant: "destructive" });
    }
  };

  return (
    <Sheet open={open} onOpenChange={onClose}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle className="font-heading">Nova Transação</SheetTitle>
          <SheetDescription>Adicione uma nova movimentação financeira</SheetDescription>
        </SheetHeader>
        <div className="mt-6 space-y-4">
          <div>
            <Label>Descrição *</Label>
            <Input placeholder="Ex: Supermercado" className="mt-1" value={desc} onChange={e => setDesc(e.target.value)} />
          </div>
          <div>
            <Label>Valor (R$) *</Label>
            <Input type="text" inputMode="decimal" placeholder="0,00" className="mt-1" value={amount} onChange={e => setAmount(e.target.value)} />
          </div>
          <div>
            <Label>Tipo</Label>
            <Select value={type} onValueChange={v => setType(v as 'income' | 'expense')}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="income">Receita</SelectItem>
                <SelectItem value="expense">Despesa</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Categoria *</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                {categories.filter(c => !c.parentId).map(c => (
                  <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Subcategoria</Label>
            <Select value={subCategory} onValueChange={setSubCategory}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                {categories
                  .filter(c => {
                    const parent = categories.find(m => m.name === category);
                    return c.parentId === parent?.id;
                  })
                  .map(c => (
                    <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                  ))}
                <SelectItem value="Geral">Geral</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Data</Label>
            <DateInput className="mt-1" value={date} onChange={e => setDate(e.target.value)} />
          </div>
          <div>
            <Label>Conta</Label>
            <Select value={account} onValueChange={setAccount}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                {['Nubank', 'Itaú', 'Inter', 'XP'].map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button className="w-full mt-4" onClick={handleSave} disabled={createTx.isPending}>
            {createTx.isPending ? 'Salvando...' : 'Salvar Transação'}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export default function Transactions() {
  const { user } = useAuth();
  const updateTx = useUpdateTransaction();
  const deleteTx = useDeleteTransaction();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [selectedTx, setSelectedTx] = useState<DisplayTransaction | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>(String(new Date().getMonth() + 1));
  const [selectedYear, setSelectedYear] = useState<string>(String(new Date().getFullYear()));
  
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const { data: dbTransactionsResponse, isLoading } = useTransactions(selectedMonth, selectedYear, page, limit, categoryFilter, typeFilter, search);
  const { data: summaryResponse } = useTransactionsSummary(selectedMonth, selectedYear, categoryFilter, typeFilter, search);

  const isLoggedIn = !!user;
  const loading = isLoggedIn ? isLoading : false;

  const dbTransactions = dbTransactionsResponse?.data;
  const meta = dbTransactionsResponse?.meta;

  const allTransactions: DisplayTransaction[] = useMemo(() => {
    if (isLoggedIn && dbTransactions) return dbTransactions.map(toDisplay);
    if (!isLoggedIn) return mockTransactions;
    return [];
  }, [isLoggedIn, dbTransactions]);

  const filtered = useMemo(() => {
    if (isLoggedIn) return allTransactions;

    return allTransactions.filter(tx => {
      if (search && !tx.description.toLowerCase().includes(search.toLowerCase())) return false;
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;

      // Filtro de mês e ano usando objeto Date
      const txDate = new Date(tx.date);
      const txYear = txDate.getFullYear();
      const txMonth = txDate.getMonth() + 1;

      if (selectedMonth !== 'all' && txMonth !== Number(selectedMonth)) return false;
      if (selectedYear !== 'all' && txYear !== Number(selectedYear)) return false;

      return true;
    });
  }, [allTransactions, search, categoryFilter, typeFilter, selectedMonth, selectedYear, isLoggedIn]);

  const summary = useMemo(() => {
    if (isLoggedIn && summaryResponse) {
      return summaryResponse;
    }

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
  }, [filtered, isLoggedIn, summaryResponse]);


  const handleSaveCategory = async (txId: string) => {
    if (isLoggedIn) {
      try {
        await updateTx.mutateAsync({ id: txId, category: editCategory });
        toast({ title: "Categoria atualizada!" });
      } catch {
        toast({ title: "Erro ao atualizar", variant: "destructive" });
      }
    }
    setEditingId(null);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteTx.mutateAsync(id);
      toast({ title: "Transação excluída com sucesso!" });
    } catch {
      toast({ title: "Erro ao excluir transação", variant: "destructive" });
    }
  };

  return (
    <AppLayout title="Transações" subtitle="Gerencie suas movimentações financeiras">
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div className="flex flex-col sm:flex-row gap-2 flex-1 w-full sm:w-auto">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Buscar transações..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
            </div>
            <Select value={selectedMonth} onValueChange={setSelectedMonth}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Mês" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todo o ano</SelectItem>
                {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'].map((m, i) => (
                  <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger className="w-[100px]">
                <SelectValue placeholder="Ano" />
              </SelectTrigger>
              <SelectContent>
                {[2024, 2025, 2026].map(y => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>


            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-[160px]">
                <Filter className="h-3 w-3 mr-1" />
                <SelectValue placeholder="Categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {categories.filter(c => !c.parentId).map(c => (
                  <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-[140px]"><SelectValue placeholder="Tipo" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="income">Receitas</SelectItem>
                <SelectItem value="expense">Despesas</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => setShowNew(true)} className="gap-2">
            <Plus className="h-4 w-4" /> Nova Transação
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card className="md:col-span-1">
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Gasto</p>
              <p className="text-2xl font-bold text-negative mt-1">{formatCurrency(summary.totalExpenses)}</p>
              <div className="flex items-center gap-2 mt-2">
                <Badge variant="outline" className={`text-[10px] ${summary.balance >= 0 ? 'text-positive border-positive/20' : 'text-negative border-negative/20'}`}>
                  Saldo: {formatCurrency(summary.balance)}
                </Badge>
              </div>
            </CardContent>
          </Card>

          <Card className="md:col-span-3 overflow-hidden">
            <CardContent className="p-4 pb-1">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">Gastos por Categoria</p>
              <div className="flex gap-4 overflow-x-auto pb-3 custom-scrollbar">
                {summary.categoryBreakdown.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-2">Sem gastos no período</p>
                ) : (
                  summary.categoryBreakdown.map(cat => (
                    <div key={cat.name} className="flex flex-col gap-1 min-w-fit pr-4 border-r last:border-0 border-secondary">
                      <span className="text-xs font-medium text-foreground truncate max-w-[120px]">{cat.name}</span>
                      <span className="text-sm font-bold text-foreground">{formatCurrency(cat.total)}</span>
                      <div className="h-1 w-full bg-secondary rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary"
                          style={{ width: `${Math.min(100, (cat.total / summary.totalExpenses) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>


        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-secondary/30">
                    {['Data', 'Descrição', 'Categoria', 'Subcategoria', 'Conta', 'Valor', ''].map(h => (
                      <th key={h} className="text-left text-xs font-medium text-muted-foreground p-4">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 6 }).map((_, i) => (
                      <tr key={i} className="border-b">
                        {Array.from({ length: 6 }).map((_, j) => (
                          <td key={j} className="p-4"><Skeleton className="h-4 w-full" /></td>
                        ))}
                      </tr>
                    ))
                  ) : filtered.length === 0 ? (
                    <tr><td colSpan={7} className="text-center p-8 text-muted-foreground text-sm">Nenhuma transação encontrada</td></tr>
                  ) : (
                    filtered.map(tx => (
                      <tr
                        key={tx.id}
                        className="border-b hover:bg-secondary/20 cursor-pointer transition-colors group"
                        onClick={() => { if (!editingId) setSelectedTx(tx); }}
                      >
                        <td className="p-4 text-sm text-muted-foreground">{formatDate(tx.date)}</td>
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <div className={`h-7 w-7 rounded-full flex items-center justify-center shrink-0 ${tx.type === 'income' ? 'bg-positive/10' : 'bg-negative/10'}`}>
                              {tx.type === 'income' ? <ArrowUpRight className="h-3 w-3 text-positive" /> : <ArrowDownRight className="h-3 w-3 text-negative" />}
                            </div>
                            <span className="text-sm font-medium text-foreground">{tx.description}</span>
                          </div>
                        </td>
                        <td className="p-4">
                          {editingId === tx.id ? (
                            <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                              <div className="flex flex-col gap-1">
                                <Select value={editCategory} onValueChange={setEditCategory}>
                                  <SelectTrigger className="h-7 text-xs w-[120px]"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    {categories.filter(c => !c.parentId).map(c => (
                                      <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleSaveCategory(tx.id)}>
                                <Check className="h-3 w-3" />
                              </Button>
                            </div>
                          ) : (
                            <div className="flex flex-col items-start gap-1">
                              <div className="flex items-center gap-1">
                                <Badge variant="secondary" className="text-[10px] font-normal px-1.5 h-4">{tx.category}</Badge>
                                <Button
                                  size="icon" variant="ghost" className="h-5 w-5 opacity-0 group-hover:opacity-100"
                                  onClick={e => { e.stopPropagation(); setEditingId(tx.id); setEditCategory(tx.category); }}
                                >
                                  <Pencil className="h-3 w-3" />
                                </Button>
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="p-4">
                          <span className="text-xs text-muted-foreground">{tx.subCategory || '-'}</span>
                        </td>
                        <td className="p-4 text-sm text-muted-foreground">{tx.account}</td>
                        <td className="p-4">
                          <span className={`text-sm font-semibold ${tx.type === 'income' ? 'text-positive' : 'text-negative'}`}>
                            {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount)}
                          </span>
                        </td>
                        <td className="p-4">
                          <Badge variant={tx.status === 'confirmed' ? 'secondary' : 'outline'} className="text-xs">
                            {tx.status === 'confirmed' ? 'Confirmada' : 'Pendente'}
                          </Badge>
                        </td>
                        <td className="p-4 text-right">
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground hover:text-negative opacity-0 group-hover:opacity-100 transition-opacity"
                                onClick={e => e.stopPropagation()}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent onClick={e => e.stopPropagation()}>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Excluir Transação</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Tem certeza que deseja excluir esta transação? Esta ação não pode ser desfeita.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction
                                  className="bg-negative hover:bg-negative/90"
                                  onClick={() => handleDelete(tx.id)}
                                >
                                  Excluir
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {meta && meta.total > 0 && (
              <div className="p-4 border-t border-secondary/30 flex items-center justify-between">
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

      <TransactionDetailPanel transaction={selectedTx} open={!!selectedTx} onClose={() => setSelectedTx(null)} />
      <NewTransactionDrawer open={showNew} onClose={() => setShowNew(false)} />
    </AppLayout>
  );
}
