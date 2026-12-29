import { useState } from "react";
import { DateInput } from "@/components/ui/date-input";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { useCreateTransaction } from "@/hooks/useTransactions";
import { useCreateRecurring } from "@/hooks/useRecurring";
import { connectedAccountRefusal, isConnectedAccount, manualEntryAccountLabel, useOwnAccounts } from "@/hooks/useAccounts";
import { useFlatCategories } from "@/hooks/useUserCategories";
import { usePlanLimitToast } from "@/hooks/usePlanLimitToast";
import { useToast } from "@/hooks/use-toast";
import { formatDate, parseCurrencyInput, todayLocal } from "@/lib/utils";
import { billingMonthLabel, effectiveCycle, previewBilling } from "@/lib/billing-month";

/** Lançar uma transação (única, fixa ou parcelada). Usado na tela de Transações e no botão global do cabeçalho. */
export function NewTransactionDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const createTx = useCreateTransaction();
  const { data: cats = [] } = useFlatCategories();
  const { data: accounts = [] } = useOwnAccounts();
  const { toast } = useToast();
  const showPlanLimit = usePlanLimitToast();
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [category, setCategory] = useState('');
  const [subCategory, setSubCategory] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [accountId, setAccountId] = useState('');
  // "Não repete" (transação única), "Todo mês" (fixo, sem fim) ou "Parcelado" (N parcelas mensais).
  const [repeat, setRepeat] = useState<'none' | 'monthly' | 'installments'>('none');
  const [installments, setInstallments] = useState('');
  const createRecurring = useCreateRecurring();
  const repeating = repeat !== 'none';
  const account = accounts.find(a => a.id === accountId);
  const invoice = account?.type === 'credit_card' && !isConnectedAccount(account)
    ? previewBilling(effectiveCycle(account), date)
    : null;

  // 409: a conta escolhida é sincronizada com o banco (a lista já a desabilita; isto cobre a lista velha em cache).
  const notifyConnectedAccount = (error: unknown): boolean => {
    const message = connectedAccountRefusal(error);
    if (!message) return false;
    toast({ title: "Esta conta não aceita lançamento manual", description: message, variant: "destructive" });
    return true;
  };

  const handleSaveRecurring = async () => {
    const total = repeat === 'installments' ? Number(installments) : null;
    if (repeat === 'installments' && (!Number.isInteger(total) || total! < 2 || total! > 60)) {
      toast({ title: "Informe de 2 a 60 parcelas", variant: "destructive" });
      return;
    }

    try {
      const result = await createRecurring.mutateAsync({
        description: desc,
        amount: parseCurrencyInput(amount),
        type,
        categoryId: category,
        subCategoryId: subCategory || null,
        accountId: accountId || null,
        startDate: date,
        totalInstallments: total,
      });
      const kind = repeat === 'installments' ? 'Parcelamento' : 'Lançamento fixo';
      toast({
        title: `${kind} criado!`,
        description: result.generatedNow > 0
          ? `${result.generatedNow} ${result.generatedNow === 1 ? 'lançamento já entrou' : 'lançamentos já entraram'} nas suas transações. Os próximos entram sozinhos todo mês.`
          : 'O primeiro entra sozinho na data escolhida.',
      });
      setDesc(''); setAmount(''); setCategory(''); setSubCategory(''); setAccountId(''); setRepeat('none'); setInstallments('');
      onClose();
    } catch (error: unknown) {
      // 402: a cota mensal do plano (as ocorrências que já venceram entram na hora e contam nela).
      if (showPlanLimit(error)) return;
      if (notifyConnectedAccount(error)) return;
      toast({
        title: "Erro ao criar o lançamento",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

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
    if (!user) {
      toast({ title: "Faça login para salvar transações", variant: "destructive" });
      return;
    }
    if (repeating) {
      await handleSaveRecurring();
      return;
    }
    try {
      const catObj = cats.find(c => c.id === category);
      const subCatObj = cats.find(c => c.id === subCategory);
      await createTx.mutateAsync({
        description: desc,
        amount: parsedAmount,
        type,
        categoryId: category,
        category: catObj?.name || category,
        subCategoryId: subCategory || undefined,
        subCategory: subCatObj?.name || subCategory || null,
        transactionDate: date,
        accountId: accountId || null,
        status: 'confirmed',
      });
      toast({ title: "Transação salva com sucesso!" });
      setDesc(''); setAmount(''); setCategory(''); setSubCategory(''); setAccountId('');
      onClose();
    } catch (error: unknown) {
      if (!showPlanLimit(error) && !notifyConnectedAccount(error)) toast({ title: "Erro ao salvar transação", variant: "destructive" });
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onClose}
      title="Nova Transação"
      description="Adicione uma nova movimentação financeira"
      onSubmit={handleSave}
      submitLabel={repeating ? (repeat === 'installments' ? 'Criar parcelamento' : 'Criar lançamento fixo') : 'Salvar Transação'}
      submitting={createTx.isPending || createRecurring.isPending}
    >
          <div>
            <Label>Descrição *</Label>
            <Input placeholder="Ex: Supermercado" className="mt-1" value={desc} onChange={e => setDesc(e.target.value)} />
          </div>
          <div>
            <Label>{repeat === 'installments' ? 'Valor de cada parcela (R$) *' : repeating ? 'Valor mensal (R$) *' : 'Valor (R$) *'}</Label>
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
            <Select value={category} onValueChange={v => { setCategory(v); setSubCategory(''); }}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                {cats.filter(c => !c.parentId).map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Subcategoria</Label>
            <Select value={subCategory} onValueChange={setSubCategory}>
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
            <Label>{repeating ? 'Primeira data' : 'Data'}</Label>
            <DateInput className="mt-1" value={date} onChange={e => setDate(e.target.value)} />
          </div>
          <div>
            <Label>Conta</Label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                {accounts.map(a => (
                  <SelectItem key={a.id} value={a.id} disabled={isConnectedAccount(a)}>{manualEntryAccountLabel(a)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {accounts.some(isConnectedAccount) && (
              <p className="mt-1 text-xs text-muted-foreground">
                Contas sincronizadas com o banco recebem os lançamentos direto do banco. Para lançar à mão, use uma conta manual.
              </p>
            )}
            {invoice && (
              <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
                {`${repeating ? 'A primeira entra' : 'Entra'} na fatura de ${billingMonthLabel(invoice.billingMonth)}, vence em ${formatDate(invoice.dueDate)}`}
              </p>
            )}
          </div>
          <div>
            <Label>Repetição</Label>
            <Select value={repeat} onValueChange={v => setRepeat(v as 'none' | 'monthly' | 'installments')}>
              <SelectTrigger className="mt-1" aria-label="Repetição"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Não repete</SelectItem>
                <SelectItem value="monthly">Todo mês (fixo)</SelectItem>
                <SelectItem value="installments">Parcelado</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {repeat === 'installments' && (
            <div>
              <Label htmlFor="tx-installments">Número de parcelas</Label>
              <Input id="tx-installments" type="text" inputMode="numeric" placeholder="Ex: 10" className="mt-1" value={installments} onChange={e => setInstallments(e.target.value.replace(/\D/g, ''))} />
            </div>
          )}
          {repeating && (
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground" role="note">
              {repeat === 'installments'
                ? 'Cada parcela entra nas suas transações no mesmo dia de cada mês, a partir da primeira data. Parcelas que já venceram entram agora.'
                : 'O lançamento entra sozinho no mesmo dia de cada mês, até você excluir. Nos meses sem esse dia, entra no último.'}
            </p>
          )}
    </FormDialog>
  );
}
