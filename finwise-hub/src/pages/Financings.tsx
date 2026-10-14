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
import { Progress } from "@/components/ui/progress";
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
import { Home, Car, GraduationCap, User, CircleDollarSign, Plus, Trash2, Building2, Calendar, CheckCircle } from "lucide-react";
import { useState } from "react";
import { InstitutionNameInput } from "@/components/institutions/InstitutionNameInput";
import { useAuth } from "@/hooks/useAuth";
import { useFinancings, useCreateFinancing, useDeleteFinancing, useFinancingsSummary, usePayFinancingInstallment } from "@/hooks/useFinancings";
import { useToast } from "@/hooks/use-toast";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
import { isUpgradeRequiredError } from "@/lib/plan-gate";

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
  const formatCurrency = useFormatCurrency();
  const { user } = useAuth();
  
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const { data: financingsResponse, isLoading, error: financingsError } = useFinancings(page, limit);
  const { data: summary, isLoading: summaryLoading, error: summaryError } = useFinancingsSummary();
  const createFinancing = useCreateFinancing();
  const deleteFinancing = useDeleteFinancing();
  const payInstallment = usePayFinancingInstallment();
  const { toast } = useToast();

  const [showNew, setShowNew] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    type: 'personal' as const,
    institution: '',
    totalAmount: '',
    outstandingAmount: '',
    monthlyPayment: '',
    interestRate: '',
    installmentsTotal: '',
    installmentsPaid: '0',
    startDate: new Date().toISOString().split('T')[0],
    endDate: '',
    status: 'active' as const,
    description: '',
    sharedWithFamily: false,
  });
  const { isReadOnly, canShare } = useDataScope();

  const loading = isLoading || summaryLoading;

  const financings = financingsResponse?.data;
  const meta = financingsResponse?.meta;

  const resetForm = () => {
    setFormData({
      name: '',
      type: 'personal',
      institution: '',
      totalAmount: '',
      outstandingAmount: '',
      monthlyPayment: '',
      interestRate: '',
      installmentsTotal: '',
      installmentsPaid: '0',
      startDate: new Date().toISOString().split('T')[0],
      endDate: '',
      status: 'active',
      description: '',
      sharedWithFamily: false,
    });
  };

  const handleCreate = async () => {
    if (!formData.name || !formData.totalAmount || !formData.monthlyPayment || !formData.installmentsTotal || !formData.interestRate || !formData.startDate || !formData.endDate) {
      toast({ title: "Preencha todos os campos obrigatórios (incluindo Taxa e Datas)", variant: "destructive" });
      return;
    }

    try {
      await createFinancing.mutateAsync({
        name: formData.name,
        type: formData.type,
        institution: formData.institution || null,
        total_amount: parseFloat(formData.totalAmount.replace(',', '.')),
        outstanding_amount: formData.outstandingAmount ? parseFloat(formData.outstandingAmount.replace(',', '.')) : parseFloat(formData.totalAmount.replace(',', '.')),
        monthly_payment: parseFloat(formData.monthlyPayment.replace(',', '.')),
        interest_rate: formData.interestRate ? parseFloat(formData.interestRate.replace(',', '.')) : null,
        installments_total: parseInt(formData.installmentsTotal),
        installments_paid: parseInt(formData.installmentsPaid) || 0,
        start_date: formData.startDate,
        end_date: formData.endDate || null,
        status: formData.status,
        description: formData.description || null,
        ...(canShare ? { shared_with_family: formData.sharedWithFamily } : {}),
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
    try {
      await deleteFinancing.mutateAsync(id);
      toast({ title: "Financiamento excluído!" });
    } catch {
      toast({ title: "Erro ao excluir", variant: "destructive" });
    }
  };

  // Patrimônio é do plano pago: o wealth-service responde 402 para o FREE. Sem isto a
  // tela mostrava a lista vazia como se o usuário não tivesse financiamentos.
  const requiresUpgrade = isUpgradeRequiredError(financingsError) || isUpgradeRequiredError(summaryError);

  if (requiresUpgrade) {
    return (
      <AppLayout title="Financiamentos" subtitle="Gerencie suas dívidas e acompanhe o progresso">
        <UpgradeRequiredCard
          title="Financiamentos disponíveis nos planos pagos"
          description="Esta funcionalidade requer um plano superior. Faça upgrade para cadastrar financiamentos, registrar o pagamento das parcelas e acompanhar o saldo devedor."
        />
      </AppLayout>
    );
  }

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
              {loading ? <Skeleton className="h-7 w-32 mt-1" /> : <p className="text-2xl font-heading font-bold text-negative">{formatCurrency(summary?.totalDebt ?? 0)}</p>}
            </CardContent>
          </Card>

          <Card className="animate-fade-in" style={{ animationDelay: '0.1s' }}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Parcela Mensal</span>
                <Calendar className="h-4 w-4 text-muted-foreground" />
              </div>
              {loading ? <Skeleton className="h-7 w-32 mt-1" /> : <p className="text-2xl font-heading font-bold">{formatCurrency(summary?.totalMonthlyPayment ?? 0)}</p>}
            </CardContent>
          </Card>

          <Card className="animate-fade-in" style={{ animationDelay: '0.2s' }}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Total Pago</span>
                <CheckCircle className="h-4 w-4 text-positive" />
              </div>
              {loading ? <Skeleton className="h-7 w-32 mt-1" /> : <p className="text-2xl font-heading font-bold text-positive">{formatCurrency(summary?.totalPaid ?? 0)}</p>}
            </CardContent>
          </Card>

          <Card className="animate-fade-in" style={{ animationDelay: '0.3s' }}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-muted-foreground">Parcelas Restantes</span>
                <User className="h-4 w-4 text-muted-foreground" />
              </div>
              {loading ? <Skeleton className="h-7 w-16 mt-1" /> : <p className="text-2xl font-heading font-bold">{summary?.totalInstallmentsRemaining ?? 0}</p>}
            </CardContent>
          </Card>
        </div>

        { }

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-heading">Meus Financiamentos</CardTitle>
              <div className="flex items-center gap-3">
                <Button size="sm" onClick={() => setShowNew(true)} className="gap-1">
                  <Plus className="h-3 w-3" /> Novo Financiamento
                </Button>
              </div>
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
                                {canShare && !isReadOnly(fin.userId) && fin.sharedWithFamily && (
                                  <Badge variant="outline" className="text-xs">Compartilhado</Badge>
                                )}
                                <OwnerBadge userId={fin.userId} />
                              </div>
                            </div>
                          </div>
                          {!isReadOnly(fin.userId) && <div className="flex items-center gap-2">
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
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button size="icon" variant="ghost" className="h-8 w-8">
                                  <Trash2 className="h-4 w-4 text-muted-foreground" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Excluir Financiamento</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Tem certeza que deseja excluir este financiamento? Esta ação não pode ser desfeita.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction
                                    className="bg-negative hover:bg-negative/90"
                                    onClick={() => handleDelete(fin.id)}
                                  >
                                    Excluir
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>}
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
              <Label>Tipo *</Label>
              <Select value={formData.type} onValueChange={(v: string) => setFormData({ ...formData, type: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {financingTypes.map(t => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Instituição *</Label>
              <InstitutionNameInput value={formData.institution} onChange={institution => setFormData({ ...formData, institution })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Valor Total (R$) *</Label>
                <Input type="text" inputMode="decimal" placeholder="0,00" className="mt-1" value={formData.totalAmount} onChange={e => setFormData({ ...formData, totalAmount: e.target.value })} />
              </div>
              <div>
                <Label>Saldo Devedor (R$)</Label>
                <Input type="text" inputMode="decimal" placeholder="0,00" className="mt-1" value={formData.outstandingAmount} onChange={e => setFormData({ ...formData, outstandingAmount: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Parcela Mensal (R$) *</Label>
                <Input type="text" inputMode="decimal" placeholder="0,00" className="mt-1" value={formData.monthlyPayment} onChange={e => setFormData({ ...formData, monthlyPayment: e.target.value })} />
              </div>
              <div>
                <Label>Taxa Juros (% a.a.) *</Label>
                <Input type="text" inputMode="decimal" placeholder="0,00" className="mt-1" value={formData.interestRate} onChange={e => setFormData({ ...formData, interestRate: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Total Parcelas *</Label>
                <Input type="number" placeholder="48" className="mt-1" value={formData.installmentsTotal} onChange={e => setFormData({ ...formData, installmentsTotal: e.target.value })} />
              </div>
              <div>
                <Label>Parcelas Pagas</Label>
                <Input type="number" placeholder="0" className="mt-1" value={formData.installmentsPaid} onChange={e => setFormData({ ...formData, installmentsPaid: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Data Início *</Label>
                <DateInput className="mt-1" value={formData.startDate} onChange={e => setFormData({ ...formData, startDate: e.target.value })} />
              </div>
              <div>
                <Label>Data Término *</Label>
                <DateInput className="mt-1" value={formData.endDate} onChange={e => setFormData({ ...formData, endDate: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Status *</Label>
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
                  id="financing-shared"
                  checked={formData.sharedWithFamily}
                  onCheckedChange={(checked) => setFormData({ ...formData, sharedWithFamily: checked })}
                />
                <div>
                  <Label htmlFor="financing-shared">Compartilhar com a família</Label>
                  <p className="text-xs text-muted-foreground">O grupo passa a ver este financiamento (somente leitura).</p>
                </div>
              </div>
            )}
            <Button className="w-full mt-4" onClick={handleCreate} disabled={createFinancing.isPending}>
              {createFinancing.isPending ? 'Salvando...' : 'Criar Financiamento'}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </AppLayout>
  );
}
