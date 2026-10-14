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
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { TrendingUp, TrendingDown, Plus, Trash2, Wallet, Building2, Percent, Pencil } from "lucide-react";
import { useState } from "react";
import { InstitutionNameInput } from "@/components/institutions/InstitutionNameInput";
import { useAuth } from "@/hooks/useAuth";
import { useInvestments, useCreateInvestment, useUpdateInvestment, useDeleteInvestment, useInvestmentsSummary, type Investment } from "@/hooks/useInvestments";
import { useToast } from "@/hooks/use-toast";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from "recharts";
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
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const { data: investmentsResponse, isLoading, error: investmentsError } = useInvestments(page, limit);
  const { data: summary, isLoading: summaryLoading, error: summaryError } = useInvestmentsSummary();
  const createInvestment = useCreateInvestment();
  const updateInvestment = useUpdateInvestment();
  const deleteInvestment = useDeleteInvestment();
  const { toast } = useToast();

  const [editingId, setEditingId] = useState<string | null>(null);

  const [showNew, setShowNew] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    type: 'fixed_income' as const,
    institution: '',
    amount: '',
    currentValue: '',
    startDate: new Date().toISOString().split('T')[0],
    endDate: '',
    rate: '',
    rateType: 'prefixado' as const,
    status: 'active' as const,
    description: '',
    sharedWithFamily: false,
  });
  const { isReadOnly, canShare } = useDataScope();

  const loading = isLoading || summaryLoading;

  const investments = investmentsResponse?.data;
  const meta = investmentsResponse?.meta;

  const resetForm = () => {
    setEditingId(null);
    setFormData({
      name: '',
      type: 'fixed_income',
      institution: '',
      amount: '',
      currentValue: '',
      startDate: new Date().toISOString().split('T')[0],
      endDate: '',
      rate: '',
      rateType: 'prefixado',
      status: 'active',
      description: '',
      sharedWithFamily: false,
    });
  };

  const handleSave = async () => {
    if (!formData.name || !formData.amount) {
      toast({ title: "Preencha os campos obrigatórios", variant: "destructive" });
      return;
    }

    const payload = {
      name: formData.name,
      type: formData.type,
      institution: formData.institution || null,
      amount: parseFloat(formData.amount.replace(',', '.')),
      current_value: formData.currentValue ? parseFloat(formData.currentValue.replace(',', '.')) : null,
      start_date: formData.startDate,
      end_date: formData.endDate || null,
      rate: formData.rate ? parseFloat(formData.rate.replace(',', '.')) : null,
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
    setFormData({
      name: inv.name,
      type: inv.type,
      institution: inv.institution || '',
      amount: String(inv.amount).replace('.', ','),
      currentValue: inv.currentValue ? String(inv.currentValue).replace('.', ',') : '',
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
  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active': return 'bg-positive/10 text-positive';
      case 'redeemed': return 'bg-primary/10 text-primary';
      case 'matured': return 'bg-muted text-muted-foreground';
      default: return 'bg-secondary';
    }
  };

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

  const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#64748b'];

  // Patrimônio é do plano pago: o wealth-service responde 402 para o FREE. Sem isto a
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
        { }
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4"
        >
          <Card className="animate-fade-in"
          >
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Total Investido</span>
                <Wallet className="h-4 w-4 text-muted-foreground" />
              </div>
              {loading ? <Skeleton className="h-7 w-32 mt-1" /> : <p className="text-2xl font-heading font-bold">{formatCurrency(summary?.totalInvested ?? 0)}</p>}
            </CardContent>
          </Card>

          <Card className="animate-fade-in" style={{ animationDelay: '0.1s' }}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Valor Atual</span>
                <Building2 className="h-4 w-4 text-muted-foreground" />
              </div>
              {loading ? <Skeleton className="h-7 w-32 mt-1" /> : <p className="text-2xl font-heading font-bold">{formatCurrency(summary?.totalCurrentValue ?? 0)}</p>}
            </CardContent>
          </Card>

          <Card className="animate-fade-in" style={{ animationDelay: '0.2s' }}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Rendimento</span>
                {(summary?.totalReturns ?? 0) >= 0 ? (
                  <TrendingUp className="h-4 w-4 text-positive" />
                ) : (
                  <TrendingDown className="h-4 w-4 text-negative" />
                )}
              </div>
              {loading ? <Skeleton className="h-7 w-32 mt-1" /> : (
                <div className="flex items-baseline gap-2">
                  <p className={`text-2xl font-heading font-bold ${(summary?.totalReturns ?? 0) >= 0 ? 'text-positive' : 'text-negative'}`}>
                    {formatCurrency(summary?.totalReturns ?? 0)}
                  </p>
                  {summary && summary.totalInvested > 0 && (
                    <span className="text-xs text-muted-foreground">({summary.returnPercentage.toFixed(2)}%)</span>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="animate-fade-in" style={{ animationDelay: '0.3s' }}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Ativos</span>
                <Percent className="h-4 w-4 text-muted-foreground" />
              </div>
              {loading ? <Skeleton className="h-7 w-16 mt-1" /> : <p className="text-2xl font-heading font-bold">{summary?.count ?? 0}</p>}
            </CardContent>
          </Card>
        </div>

        {summary && summary.totalCurrentValue > 0 && (
          <div className="grid gap-4 md:grid-cols-2">
            <Card className="animate-fade-in" style={{ animationDelay: '0.4s' }}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-heading">Alocação por Instituição</CardTitle>
              </CardHeader>
              <CardContent className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={getInstitutionChartData()} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                      {getInstitutionChartData().map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: number) => formatCurrency(value)} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="animate-fade-in" style={{ animationDelay: '0.5s' }}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-heading">Alocação por Tipo</CardTitle>
              </CardHeader>
              <CardContent className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={getTypeChartData()} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                      {getTypeChartData().map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: number) => formatCurrency(value)} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        )}

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-heading">Meus Investimentos</CardTitle>
              <div className="flex items-center gap-3">
                <Button size="sm" onClick={() => { resetForm(); setShowNew(true); }} className="gap-1">
                  <Plus className="h-3 w-3" /> Novo Investimento
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-4">
                {[1, 2, 3].map(i => (
                  <Skeleton key={i} className="h-24 w-full" />
                ))}
              </div>
            ) : !investments || investments.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <p>Nenhum investimento cadastrado</p>
                <Button className="mt-4" onClick={() => setShowNew(true)}>
                  Adicionar primeiro investimento
                </Button>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-2">
                {investments.map((inv) => {
                  const returns = (inv.currentValue || inv.amount) - inv.amount;
                  const returnPct = inv.amount > 0 ? (returns / inv.amount) * 100 : 0;
                  return (
                    <Card key={inv.id} className="border">
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between mb-2">
                          <div>
                            <h3 className="font-semibold text-foreground">{inv.name}</h3>
                            <div className="flex items-center gap-2 mt-1">
                              <Badge variant="secondary" className="text-xs">{getTypeLabel(inv.type)}</Badge>
                              <Badge variant="outline" className={`text-xs ${getStatusColor(inv.status)}`}>
                                {getStatusLabel(inv.status)}
                              </Badge>
                              {canShare && !isReadOnly(inv.userId) && inv.sharedWithFamily && (
                                <Badge variant="outline" className="text-xs">Compartilhado</Badge>
                              )}
                              <OwnerBadge userId={inv.userId} />
                            </div>
                          </div>
                          {!isReadOnly(inv.userId) && <div className="flex items-center gap-1">
                            <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-primary" onClick={() => handleEdit(inv)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <AlertDialog>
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
                            </AlertDialog>
                          </div>}
                        </div>

                        <div className="grid grid-cols-3 gap-4 mt-4">
                          <div>
                            <p className="text-xs text-muted-foreground">Investido</p>
                            <p className="font-semibold">{formatCurrency(inv.amount)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Atual</p>
                            <p className="font-semibold">{formatCurrency(inv.currentValue || inv.amount)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Rendimento</p>
                            <p className={`font-semibold ${returns >= 0 ? 'text-positive' : 'text-negative'}`}>
                              {returns >= 0 ? '+' : ''}{formatCurrency(returns)} ({returnPct.toFixed(1)}%)
                            </p>
                          </div>
                        </div>

                        {inv.institution && (
                          <p className="text-xs text-muted-foreground mt-2">
                            <Building2 className="h-3 w-3 inline mr-1" />
                            {inv.institution}
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}

            {meta && meta.total > 0 && (
              <div className="pt-4 mt-4 border-t border-secondary/30 flex items-center justify-between">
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

      <Sheet open={showNew} onOpenChange={(open) => {
        if (!open) resetForm();
        setShowNew(open);
      }}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle className="font-heading">{editingId ? 'Editar Investimento' : 'Novo Investimento'}</SheetTitle>
            <SheetDescription>{editingId ? 'Altere as informações do seu investimento' : 'Cadastre um novo investimento'}</SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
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
              <Label>Instituição</Label>
              <InstitutionNameInput value={formData.institution} onChange={institution => setFormData({ ...formData, institution })} />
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
            <Button className="w-full mt-4" onClick={handleSave} disabled={createInvestment.isPending || updateInvestment.isPending}>
              {createInvestment.isPending || updateInvestment.isPending ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Criar Investimento'}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </AppLayout>
  );
}
