import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Home, Car, GraduationCap, User, CircleDollarSign, Plus, Trash2, Building2, Calendar, CheckCircle } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useFinancings, useCreateFinancing, useUpdateFinancing, useDeleteFinancing, useFinancingsSummary, usePayFinancingInstallment } from "@/hooks/useFinancings";
import { useToast } from "@/hooks/use-toast";

const financingTypes = [
  { value: 'real_estate', label: 'Imobiliário', icon: Home },
  { value: 'vehicle', label: 'Veicular', icon: Car },
  { value: 'personal', label: 'Pessoal', icon: User },
  { value: 'education', label: 'Educacional', icon: GraduationCap },
  { value: 'other', label: 'Outros', icon: CircleDollarSign },
];

const statusOptions = [
  { value: 'active', label: 'Ativo' },
  { value: 'paid_off', label: 'Quitado' },
  { value: 'cancelled', label: 'Cancelado' },
];

function formatCurrency(value: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
}

function getTypeIcon(type: string) {
  return financingTypes.find(t => t.value === type)?.icon || CircleDollarSign;
}

function getTypeLabel(type: string) {
  return financingTypes.find(t => t.value === type)?.label || type;
}

function getStatusLabel(status: string) {
  return statusOptions.find(s => s.value === status)?.label || status;
}

function getStatusColor(status: string) {
  switch (status) {
    case 'active': return 'bg-warning/10 text-warning';
    case 'paid_off': return 'bg-positive/10 text-positive';
    case 'cancelled': return 'bg-muted text-muted-foreground';
    default: return 'bg-secondary';
  }
}

export default function Financings() {
  const { user } = useAuth();
  const { data: financings, isLoading } = useFinancings();
  const { data: summary } = useFinancingsSummary();
  const createFinancing = useCreateFinancing();
  const deleteFinancing = useDeleteFinancing();
  const payInstallment = usePayFinancingInstallment();
  const { toast } = useToast();

  const [showNew, setShowNew] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    type: 'personal' as const,
    institution: '',
    total_amount: '',
    outstanding_amount: '',
    monthly_payment: '',
    interest_rate: '',
    installments_total: '',
    installments_paid: '0',
    start_date: new Date().toISOString().split('T')[0],
    end_date: '',
    status: 'active' as const,
    description: '',
  });

  const isLoggedIn = !!user;
  const loading = isLoggedIn ? isLoading : false;

  const resetForm = () => {
    setFormData({
      name: '',
      type: 'personal',
      institution: '',
      total_amount: '',
      outstanding_amount: '',
      monthly_payment: '',
      interest_rate: '',
      installments_total: '',
      installments_paid: '0',
      start_date: new Date().toISOString().split('T')[0],
      end_date: '',
      status: 'active',
      description: '',
    });
  };

  const handleCreate = async () => {
    if (!isLoggedIn) {
      toast({ title: "Faça login para criar financiamentos", variant: "destructive" });
      return;
    }
    if (!formData.name || !formData.total_amount || !formData.monthly_payment || !formData.installments_total) {
      toast({ title: "Preencha os campos obrigatórios", variant: "destructive" });
      return;
    }

    try {
      await createFinancing.mutateAsync({
        name: formData.name,
        type: formData.type,
        institution: formData.institution || null,
        total_amount: parseFloat(formData.total_amount),
        outstanding_amount: formData.outstanding_amount ? parseFloat(formData.outstanding_amount) : parseFloat(formData.total_amount),
        monthly_payment: parseFloat(formData.monthly_payment),
        interest_rate: formData.interest_rate ? parseFloat(formData.interest_rate) : null,
        installments_total: parseInt(formData.installments_total),
        installments_paid: parseInt(formData.installments_paid) || 0,
        start_date: formData.start_date,
        end_date: formData.end_date || null,
        status: formData.status,
        description: formData.description || null,
      });
      toast({ title: "Financiamento criado!" });
      resetForm();
      setShowNew(false);
    } catch {
      toast({ title: "Erro ao criar financiamento", variant: "destructive" });
    }
  };

  const handlePayInstallment = async (id: string) => {
    try {
      await payInstallment.mutateAsync(id);
      toast({ title: "Parcela paga!" });
    } catch {
      toast({ title: "Erro ao registrar parcela", variant: "destructive" });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Tem certeza que deseja excluir este financiamento?")) return;
    try {
      await deleteFinancing.mutateAsync(id);
      toast({ title: "Financiamento excluído!" });
    } catch {
      toast({ title: "Erro ao excluir", variant: "destructive" });
    }
  };

  return (
    <AppLayout title="Financiamentos" subtitle="Gerencie suas dívidas e acompanhe o progresso">
      <div className="space-y-6">
        { }

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card className="animate-fade-in">
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Dívida Total</span>
                <CircleDollarSign className="h-4 w-4 text-negative" />
              </div>
              <p className="text-2xl font-heading font-bold text-negative">{summary ? formatCurrency(summary.totalDebt) : 'R$ 0,00'}</p>
            </CardContent>
          </Card>

          <Card className="animate-fade-in" style={{ animationDelay: '0.1s' }}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Parcela Mensal</span>
                <Calendar className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-2xl font-heading font-bold">{summary ? formatCurrency(summary.totalMonthlyPayment) : 'R$ 0,00'}</p>
            </CardContent>
          </Card>

          <Card className="animate-fade-in" style={{ animationDelay: '0.2s' }}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Total Pago</span>
                <CheckCircle className="h-4 w-4 text-positive" />
              </div>
              <p className="text-2xl font-heading font-bold text-positive">{summary ? formatCurrency(summary.totalPaid) : 'R$ 0,00'}</p>
            </CardContent>
          </Card>

          <Card className="animate-fade-in" style={{ animationDelay: '0.3s' }}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Parcelas Restantes</span>
                <User className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-2xl font-heading font-bold">{summary?.totalInstallmentsRemaining ?? 0}</p>
            </CardContent>
          </Card>
        </div>

        { }

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-heading">Meus Financiamentos</CardTitle>
              <Button size="sm" onClick={() => setShowNew(true)} className="gap-1">
                <Plus className="h-3 w-3" /> Novo Financiamento
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-4">
                {[1, 2, 3].map(i => (
                  <Skeleton key={i} className="h-32 w-full" />
                ))}
              </div>
            ) : !financings || financings.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <p>Nenhum financiamento cadastrado</p>
                <Button className="mt-4" onClick={() => setShowNew(true)}>
                  Adicionar primeiro financiamento
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {financings.map((fin) => {
                  const progress = fin.installments_total > 0
                    ? (fin.installments_paid / fin.installments_total) * 100
                    : 0;
                  const TypeIcon = getTypeIcon(fin.type);
                  return (
                    <Card key={fin.id} className="border">
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between mb-2">
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-10 rounded-lg bg-secondary flex items-center justify-center">
                              <TypeIcon className="h-5 w-5" />
                            </div>
                            <div>
                              <h3 className="font-semibold text-foreground">{fin.name}</h3>
                              <div className="flex items-center gap-2 mt-1">
                                <Badge variant="secondary" className="text-xs">{getTypeLabel(fin.type)}</Badge>
                                <Badge variant="outline" className={`text-xs ${getStatusColor(fin.status)}`}>
                                  {getStatusLabel(fin.status)}
                                </Badge>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {fin.status === 'active' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handlePayInstallment(fin.id)}
                                disabled={payInstallment.isPending}
                              >
                                Pagar parcela
                              </Button>
                            )}
                            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => handleDelete(fin.id)}>
                              <Trash2 className="h-4 w-4 text-muted-foreground" />
                            </Button>
                          </div>
                        </div>

                        <div className="mt-4 mb-3">
                          <div className="flex justify-between text-xs text-muted-foreground mb-1">
                            <span>{fin.installments_paid} de {fin.installments_total} parcelas</span>
                            <span>{progress.toFixed(0)}%</span>
                          </div>
                          <Progress value={progress} className="h-2" />
                        </div>

                        <div className="grid grid-cols-3 gap-4">
                          <div>
                            <p className="text-xs text-muted-foreground">Valor Total</p>
                            <p className="font-semibold">{formatCurrency(fin.total_amount)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Saldo Devedor</p>
                            <p className="font-semibold text-negative">{formatCurrency(fin.outstanding_amount)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Parcela</p>
                            <p className="font-semibold">{formatCurrency(fin.monthly_payment)}/mes</p>
                          </div>
                        </div>

                        {fin.institution && (
                          <p className="text-xs text-muted-foreground mt-2">
                            <Building2 className="h-3 w-3 inline mr-1" />
                            {fin.institution}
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

      { }
      <Sheet open={showNew} onOpenChange={setShowNew}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle className="font-heading">Novo Financiamento</SheetTitle>
            <SheetDescription>Cadastre um novo financiamento ou empréstimo</SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <div>
              <Label>Nome *</Label>
              <Input placeholder="Ex: Financiamento Casa" className="mt-1" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} />
            </div>
            <div>
              <Label>Tipo</Label>
              <Select value={formData.type} onValueChange={(v: any) => setFormData({ ...formData, type: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {financingTypes.map(t => (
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
                <Label>Valor Total (R$) *</Label>
                <Input type="number" placeholder="0,00" className="mt-1" value={formData.total_amount} onChange={e => setFormData({ ...formData, total_amount: e.target.value })} />
              </div>
              <div>
                <Label>Saldo Devedor (R$)</Label>
                <Input type="number" placeholder="0,00" className="mt-1" value={formData.outstanding_amount} onChange={e => setFormData({ ...formData, outstanding_amount: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Parcela Mensal (R$) *</Label>
                <Input type="number" placeholder="0,00" className="mt-1" value={formData.monthly_payment} onChange={e => setFormData({ ...formData, monthly_payment: e.target.value })} />
              </div>
              <div>
                <Label>Taxa Juros (% a.a.)</Label>
                <Input type="number" step="0.01" placeholder="0,00" className="mt-1" value={formData.interest_rate} onChange={e => setFormData({ ...formData, interest_rate: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Total Parcelas *</Label>
                <Input type="number" placeholder="48" className="mt-1" value={formData.installments_total} onChange={e => setFormData({ ...formData, installments_total: e.target.value })} />
              </div>
              <div>
                <Label>Parcelas Pagas</Label>
                <Input type="number" placeholder="0" className="mt-1" value={formData.installments_paid} onChange={e => setFormData({ ...formData, installments_paid: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Data Início</Label>
                <Input type="date" className="mt-1" value={formData.start_date} onChange={e => setFormData({ ...formData, start_date: e.target.value })} />
              </div>
              <div>
                <Label>Data Término</Label>
                <Input type="date" className="mt-1" value={formData.end_date} onChange={e => setFormData({ ...formData, end_date: e.target.value })} />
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
            <Button className="w-full mt-4" onClick={handleCreate} disabled={createFinancing.isPending}>
              {createFinancing.isPending ? 'Salvando...' : 'Criar Financiamento'}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </AppLayout>
  );
}
