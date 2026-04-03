import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Search, Filter, X, ArrowUpRight, ArrowDownRight, Pencil, Check } from "lucide-react";
import { transactions, categories, formatCurrency, formatDate, type Transaction } from "@/lib/mock-data";
import { useState, useEffect, useMemo } from "react";

function TransactionDetailPanel({ transaction, open, onClose }: {
  transaction: Transaction | null; open: boolean; onClose: () => void;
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
  return (
    <Sheet open={open} onOpenChange={onClose}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle className="font-heading">Nova Transação</SheetTitle>
          <SheetDescription>Adicione uma nova movimentação financeira</SheetDescription>
        </SheetHeader>
        <div className="mt-6 space-y-4">
          <div>
            <Label>Descrição</Label>
            <Input placeholder="Ex: Supermercado" className="mt-1" />
          </div>
          <div>
            <Label>Valor (R$)</Label>
            <Input type="number" placeholder="0,00" className="mt-1" />
          </div>
          <div>
            <Label>Tipo</Label>
            <Select>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="income">Receita</SelectItem>
                <SelectItem value="expense">Despesa</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Categoria</Label>
            <Select>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Data</Label>
            <Input type="date" className="mt-1" />
          </div>
          <div>
            <Label>Conta</Label>
            <Select>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                {['Nubank', 'Itaú', 'Inter', 'XP'].map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button className="w-full mt-4">Salvar Transação</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export default function Transactions() {
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 800);
    return () => clearTimeout(t);
  }, []);

  const filtered = useMemo(() => {
    return transactions.filter(tx => {
      if (search && !tx.description.toLowerCase().includes(search.toLowerCase())) return false;
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      return true;
    });
  }, [search, categoryFilter, typeFilter]);

  return (
    <AppLayout title="Transações" subtitle="Gerencie suas movimentações financeiras">
      <div className="space-y-4">
        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div className="flex flex-col sm:flex-row gap-2 flex-1 w-full sm:w-auto">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Buscar transações..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
            </div>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-[160px]">
                <Filter className="h-3 w-3 mr-1" />
                <SelectValue placeholder="Categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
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

        {/* Table */}
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-secondary/30">
                    {['Data', 'Descrição', 'Categoria', 'Conta', 'Valor', ''].map(h => (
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
                    <tr><td colSpan={6} className="text-center p-8 text-muted-foreground text-sm">Nenhuma transação encontrada</td></tr>
                  ) : (
                    filtered.map(tx => (
                      <tr
                        key={tx.id}
                        className="border-b hover:bg-secondary/20 cursor-pointer transition-colors"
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
                              <Select value={editCategory} onValueChange={setEditCategory}>
                                <SelectTrigger className="h-7 text-xs w-[120px]"><SelectValue /></SelectTrigger>
                                <SelectContent>{categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                              </Select>
                              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditingId(null)}>
                                <Check className="h-3 w-3" />
                              </Button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <Badge variant="secondary" className="text-xs font-normal">{tx.category}</Badge>
                              <Button
                                size="icon" variant="ghost" className="h-6 w-6 opacity-0 group-hover:opacity-100"
                                onClick={e => { e.stopPropagation(); setEditingId(tx.id); setEditCategory(tx.category); }}
                              >
                                <Pencil className="h-3 w-3" />
                              </Button>
                            </div>
                          )}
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
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      <TransactionDetailPanel transaction={selectedTx} open={!!selectedTx} onClose={() => setSelectedTx(null)} />
      <NewTransactionDrawer open={showNew} onClose={() => setShowNew(false)} />
    </AppLayout>
  );
}
