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
import { Home, Car, GraduationCap, User, CircleDollarSign, Plus, Trash2, Building2, Pencil } from "lucide-react";
import { Stat, StatRow } from "@/components/data/Stat";
import { EmptyState } from "@/components/data/EmptyState";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { useState } from "react";
import { FinancingBalanceDialog } from "@/components/financings/FinancingBalanceDialog";
import { InstitutionNameSelect } from "@/components/institutions/InstitutionNameSelect";
import { useAuth } from "@/hooks/useAuth";
import { useFinancings, useCreateFinancing, useUpdateFinancing, useDeleteFinancing, useFinancingsSummary, type Financing } from "@/hooks/useFinancings";
import { useToast } from "@/hooks/use-toast";
import { parseCurrencyInput, todayLocal } from "@/lib/utils";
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

export default function Financings() {
  const formatCurrency = useFormatCurrency();
  const { user } = useAuth();
  
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const { data: financingsResponse, isLoading, error: financingsError, refetch: refetchFinancings } = useFinancings(page, limit);
  const { data: summary, isLoading: summaryLoading, error: summaryError } = useFinancingsSummary();
  const createFinancing = useCreateFinancing();
  const updateFinancing = useUpdateFinancing();
  const deleteFinancing = useDeleteFinancing();
  const { toast } = useToast();

  const [showNew, setShowNew] = useState(false);
  // Financiamento cujo saldo devedor está sendo atualizado (diálogo próprio).
  const [balanceTarget, setBalanceTarget] = useState<Financing | null>(null);
  // Id do financiamento em edição; o mesmo diálogo serve para criar e editar.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    type: 'personal' as const,
    institution: '',
    institutionId: null as string | null,
    totalAmount: '',
    outstandingAmount: '',
    monthlyPayment: '',
    interestRate: '',
    installmentsTotal: '',
    installmentsPaid: '0',
    startDate: todayLocal(),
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
      institutionId: null,
      totalAmount: '',
      outstandingAmount: '',
      monthlyPayment: '',
      interestRate: '',
      installmentsTotal: '',
      installmentsPaid: '0',
      startDate: todayLocal(),
      endDate: '',
      status: 'active',
      description: '',
      sharedWithFamily: false,
    });
  };

  // Número vindo da API para o campo de texto no formato brasileiro (1250.5 -> "1250,5").
  const toField = (value: number | null | undefined) =>
    value === null || value === undefined ? '' : String(value).replace('.', ',');

  const openCreate = () => {
    setEditingId(null);
    resetForm();
    setShowNew(true);
  };

  const openEdit = (fin: Financing) => {
    setEditingId(fin.id);
    setFormData({
      name: fin.name,
      type: fin.type as typeof formData.type,
      institution: fin.institution ?? '',
      institutionId: fin.institution_id ?? null,
      totalAmount: toField(fin.total_amount),
      outstandingAmount: toField(fin.outstanding_amount),
      monthlyPayment: toField(fin.monthly_payment),
      interestRate: toField(fin.interest_rate),
      installmentsTotal: String(fin.installments_total),
      installmentsPaid: String(fin.installments_paid),
      startDate: fin.start_date?.slice(0, 10) ?? '',
      endDate: fin.end_date?.slice(0, 10) ?? '',
      status: fin.status as typeof formData.status,
      description: fin.description ?? '',
      sharedWithFamily: fin.sharedWithFamily ?? false,
    });
    setShowNew(true);
  };

  const closeForm = (open: boolean) => {
    setShowNew(open);
    if (!open) {
      setEditingId(null);
      resetForm();
    }
  };

  const handleSubmit = async () => {
    if (!formData.name || !formData.totalAmount || !formData.monthlyPayment || !formData.installmentsTotal || !formData.interestRate || !formData.startDate || !formData.endDate) {
      toast({ title: "Preencha todos os campos obrigatórios (incluindo Taxa e Datas)", variant: "destructive" });
      return;
    }
    const amounts = [
      parseCurrencyInput(formData.totalAmount),
      parseCurrencyInput(formData.monthlyPayment),
      parseCurrencyInput(formData.interestRate),
      ...(formData.outstandingAmount ? [parseCurrencyInput(formData.outstandingAmount)] : []),
    ];
    if (amounts.some((value) => !Number.isFinite(value) || value < 0)) {
      toast({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
      return;
    }

    const payload = {
      name: formData.name,
      type: formData.type,
      institution: formData.institution || null,
      institution_id: formData.institutionId,
      total_amount: parseCurrencyInput(formData.totalAmount),
      // Na criação, sem saldo informado o devedor é o valor total; na edição, o campo já vem preenchido.
      outstanding_amount: formData.outstandingAmount ? parseCurrencyInput(formData.outstandingAmount) : parseCurrencyInput(formData.totalAmount),
      monthly_payment: parseCurrencyInput(formData.monthlyPayment),
      interest_rate: formData.interestRate ? parseCurrencyInput(formData.interestRate) : null,
      installments_total: parseInt(formData.installmentsTotal),
      installments_paid: parseInt(formData.installmentsPaid) || 0,
      start_date: formData.startDate,
      end_date: formData.endDate || null,
      status: formData.status,
      ...(canShare ? { shared_with_family: formData.sharedWithFamily } : {}),
    };

    try {
      if (editingId) {
        await updateFinancing.mutateAsync({
          id: editingId,
          ...payload,
          description: formData.description || null,
        } as Partial<Financing> & { id: string });
        toast({ title: "Financiamento atualizado!" });
      } else {
        await createFinancing.mutateAsync({ ...payload, description: formData.description || null } as never);
        toast({ title: "Financiamento criado!" });
      }
      closeForm(false);
    } catch (error: unknown) {
      // O 400 da API explica o que corrigir (ex.: parcelas pagas acima do total).
      toast({
        title: `Erro ao ${editingId ? 'atualizar' : 'criar'} financiamento`,
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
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

  // Patrimônio é do plano pago: o core-finance-service responde 402 para o FREE. Sem isto a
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
        <section aria-label="Resumo das dívidas" className="space-y-6">
          <Stat
            size="hero"
            label="Dívida total"
            value={formatCurrency(summary?.totalDebt ?? 0)}
            hint="Saldo devedor de todos os financiamentos"
            loading={loading}
          />
          <StatRow className="border-t pt-5">
            <Stat label="Parcela mensal" value={formatCurrency(summary?.totalMonthlyPayment ?? 0)} loading={loading} />
            <Stat label="Total pago" value={formatCurrency(summary?.totalPaid ?? 0)} loading={loading} />
            <Stat label="Parcelas restantes" value={summary?.totalInstallmentsRemaining ?? 0} loading={loading} />
          </StatRow>
        </section>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle>Meus financiamentos</CardTitle>
              <div className="flex items-center gap-3">
                <Button size="sm" onClick={openCreate} className="gap-1">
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
            ) : financingsError ? (
              <QueryErrorState title="Não foi possível carregar os financiamentos" onRetry={() => refetchFinancings()} />
            ) : !financings || financings.length === 0 ? (
              <EmptyState
                title="Nenhum financiamento cadastrado"
                description="Cadastre seus financiamentos para acompanhar parcelas e saldo devedor."
                action={<Button onClick={openCreate}>Adicionar primeiro financiamento</Button>}
              />
            ) : (
              <div className="divide-y">
                {financings.map((fin) => {
                  const progress = fin.installments_total > 0
                    ? (fin.installments_paid / fin.installments_total) * 100
                    : 0;
                  const TypeIcon = getTypeIcon(fin.type);
                  return (
                    <div key={fin.id} className="py-5 first:pt-0 last:pb-0">
                      <div>
                        <div className="flex items-start justify-between mb-2">
                          <div className="flex items-center gap-3">
                            <TypeIcon className="h-5 w-5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
                            <div>
                              <h3 className="text-sm font-medium text-foreground">{fin.name}</h3>
                              <div className="flex items-center gap-2 mt-1">
                                <Badge variant="neutral">{getTypeLabel(fin.type)}</Badge>
                                {fin.status !== 'active' && (
                                  <Badge variant={fin.status === 'paid_off' ? 'positive' : 'neutral'}>
                                    {getStatusLabel(fin.status)}
                                  </Badge>
                                )}
                                {canShare && !isReadOnly(fin.userId) && fin.sharedWithFamily && (
                                  <Badge variant="neutral">Compartilhado</Badge>
                                )}
                                <OwnerBadge userId={fin.userId} />
                              </div>
                            </div>
                          </div>
                          {!isReadOnly(fin.userId) && fin.source === 'open_finance' && (
                            <p className="text-xs text-muted-foreground">Atualizado pelo seu banco</p>
                          )}
                          {!isReadOnly(fin.userId) && fin.source !== 'open_finance' && <div className="flex items-center gap-2">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              aria-label={`Editar ${fin.name}`}
                              onClick={() => openEdit(fin)}
                            >
                              <Pencil className="h-4 w-4 text-muted-foreground" />
                            </Button>
                            {fin.status !== 'cancelled' && (
                              <Button size="sm" variant="outline" onClick={() => setBalanceTarget(fin)}>
                                Atualizar saldo
                              </Button>
                            )}
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Excluir ${fin.name}`}>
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
                          <Progress value={progress} className="h-1.5" />
                        </div>

                        <div className="grid grid-cols-3 gap-4">
                          <div>
                            <p className="text-xs text-muted-foreground">Valor total</p>
                            <p className="num text-sm text-foreground">{formatCurrency(fin.total_amount)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Saldo devedor</p>
                            <p className="num text-sm font-medium text-foreground">{formatCurrency(fin.outstanding_amount)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Parcela</p>
                            <p className="num text-sm text-foreground">{formatCurrency(fin.monthly_payment)}/mês</p>
                          </div>
                        </div>

                        {fin.institution && (
                          <p className="text-xs text-muted-foreground mt-3">
                            <Building2 className="h-3 w-3 inline mr-1" />
                            {fin.institution}
                          </p>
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
        onOpenChange={closeForm}
        size="lg"
        title={editingId ? "Editar Financiamento" : "Novo Financiamento"}
        description={editingId ? "Altere os dados do seu financiamento" : "Cadastre um novo financiamento ou empréstimo"}
        onSubmit={handleSubmit}
        submitLabel={editingId ? "Salvar Alterações" : "Criar Financiamento"}
        submitting={createFinancing.isPending || updateFinancing.isPending}
      >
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
              <InstitutionNameSelect name={formData.institution} institutionId={formData.institutionId} onChange={({ id, name }) => setFormData(prev => ({ ...prev, institution: name, institutionId: id }))} />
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
      </FormDialog>
      <FinancingBalanceDialog financing={balanceTarget} onClose={() => setBalanceTarget(null)} />
    </AppLayout>
  );
}
