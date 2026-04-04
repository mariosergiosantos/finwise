import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { TrendingUp, TrendingDown, Plus, Pencil, Trash2, Wallet, Building2, Calendar, Percent } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useInvestments, useCreateInvestment, useUpdateInvestment, useDeleteInvestment, useInvestmentsSummary } from "@/hooks/useInvestments";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

const investmentTypes = [
  { value: 'fixed_income', label: 'Renda Fixa' },
  { value: 'variable_income', label: 'Renda Variável' },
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

function formatCurrency(value: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
}

export default function Investments() {
  const { user } = useAuth();
  const { data: investments, isLoading } = useInvestments();
  const { data: summary } = useInvestmentsSummary();
  const createInvestment = useCreateInvestment();
  const updateInvestment = useUpdateInvestment();
  const deleteInvestment = useDeleteInvestment();
  const { toast } = useToast();

  const [showNew, setShowNew] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    type: 'fixed_income' as const,
    institution: '',
    amount: '',
    current_value: '',
    start_date: new Date().toISOString().split('T')[0],
    end_date: '',
    rate: '',
    rate_type: 'prefixado' as const,
    status: 'active' as const,
    description: '',
  });

  const isLoggedIn = !!user;
  const loading = isLoggedIn ? isLoading : false;

  const resetForm = () => {
    setFormData({
      name: '',
      type: 'fixed_income',
      institution: '',
      amount: '',
      current_value: '',
      start_date: new Date().toISOString().split('T')[0],
      end_date: '',
      rate: '',
      rate_type: 'prefixado',
      status: 'active',
      description: '',
    });
  };

  const handleCreate = async () => {
    if (!isLoggedIn) {
      toast({ title: "Faça login para criar investimentos", variant: "destructive" });
      return;
    }
    if (!formData.name || !formData.amount) {
      toast({ title: "Preencha os campos obrigatórios", variant: "destructive" });
      return;
    }

    try {
      await createInvestment.mutateAsync({
        name: formData.name,
        type: formData.type,
        institution: formData.institution || null,
        amount: parseFloat(formData.amount),
        current_value: formData.current_value ? parseFloat(formData.current_value) : null,
        start_date: formData.start_date,
        end_date: formData.end_date || null,
        rate: formData.rate ? parseFloat(formData.rate) : null,
        rate_type: formData.rate_type || null,
        status: formData.status,
        description: formData.description || null,
      });
      toast({ title: "Investimento criado!" });
      resetForm();
      setShowNew(false);
    } catch {
      toast({ title: "Erro ao criar investimento", variant: "destructive" });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Tem certeza que deseja excluir este investimento?")) return;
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

  return (
    <AppLayout title="Investimentos" subtitle="Gerencie seus investimentos e acompanhe a evolução">
      <div className="space-y-6">
        {}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4"
>
          <Card className="animate-fade-in"
>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Total Investido</span>
                <Wallet className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-2xl font-heading font-bold">{summary ? formatCurrency(summary.totalInvested) : 'R$ 0,00'}</p>
            </CardContent>
          </Card>

          <Card className="animate-fade-in" style={{ animationDelay: '0.1s' }}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Valor Atual</span>
                <Building2 className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-2xl font-heading font-bold">{summary ? formatCurrency(summary.totalCurrentValue) : 'R$ 0,00'}</p>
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
              <div className="flex items-baseline gap-2">
                <p className={`text-2xl font-heading font-bold ${(summary?.totalReturns ?? 0) >= 0 ? 'text-positive' : 'text-negative'}`}>
                  {summary ? formatCurrency(summary.totalReturns) : 'R$ 0,00'}
                </p>
                {summary && summary.totalInvested > 0 && (
                  <span className="text-xs text-muted-foreground">({summary.returnPercentage.toFixed(2)}%)</span>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="animate-fade-in" style={{ animationDelay: '0.3s' }}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Ativos</span>
                <Percent className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-2xl font-heading font-bold">{summary?.count ?? 0}</p>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-heading">Meus Investimentos</CardTitle>
              <Button size="sm" onClick={() => setShowNew(true)} className="gap-1">
                <Plus className="h-3 w-3" /> Novo Investimento
              </Button>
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
              <div className="space-y-3">
                {investments.map((inv) => {
                  const returns = (inv.current_value || inv.amount) - inv.amount;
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
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => handleDelete(inv.id)}>
                              <Trash2 className="h-4 w-4 text-muted-foreground" />
                            </Button>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-4 mt-4">
                          <div>
                            <p className="text-xs text-muted-foreground">Investido</p>
                            <p className="font-semibold">{formatCurrency(inv.amount)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Atual</p>
                            <p className="font-semibold">{formatCurrency(inv.current_value || inv.amount)}</p>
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
          </CardContent>
        </Card>
      </div>

      <Sheet open={showNew} onOpenChange={setShowNew}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle className="font-heading">Novo Investimento</SheetTitle>
            <SheetDescription>Cadastre um novo investimento</SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <div>
              <Label>Nome *</Label>
              <Input placeholder="Ex: CDB Banco X" className="mt-1" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} />
            </div>
            <div>
              <Label>Tipo</Label>
              <Select value={formData.type} onValueChange={(v: any) => setFormData({ ...formData, type: v })}>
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
              <Input placeholder="Ex: Banco do Brasil" className="mt-1" value={formData.institution} onChange={e => setFormData({ ...formData, institution: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Valor Investido (R$) *</Label>
                <Input type="number" placeholder="0,00" className="mt-1" value={formData.amount} onChange={e => setFormData({ ...formData, amount: e.target.value })} />
              </div>
              <div>
                <Label>Valor Atual (R$)</Label>
                <Input type="number" placeholder="0,00" className="mt-1" value={formData.current_value} onChange={e => setFormData({ ...formData, current_value: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Data Início</Label>
                <Input type="date" className="mt-1" value={formData.start_date} onChange={e => setFormData({ ...formData, start_date: e.target.value })} />
              </div>
              <div>
                <Label>Data Vencimento</Label>
                <Input type="date" className="mt-1" value={formData.end_date} onChange={e => setFormData({ ...formData, end_date: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Taxa (%) </Label>
                <Input type="number" step="0.01" placeholder="0,00" className="mt-1" value={formData.rate} onChange={e => setFormData({ ...formData, rate: e.target.value })} />
              </div>
              <div>
                <Label>Tipo Taxa</Label>
                <Select value={formData.rate_type} onValueChange={(v: any) => setFormData({ ...formData, rate_type: v })}>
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
              <Select value={formData.status} onValueChange={(v: any) => setFormData({ ...formData, status: v })}>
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
            <Button className="w-full mt-4" onClick={handleCreate} disabled={createInvestment.isPending}>
              {createInvestment.isPending ? 'Salvando...' : 'Criar Investimento'}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </AppLayout>
  );
}
