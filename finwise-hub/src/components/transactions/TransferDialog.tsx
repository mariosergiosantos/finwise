import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { accountOptionLabel, useOwnAccounts } from "@/hooks/useAccounts";
import { useCreateTransfer } from "@/hooks/useTransactions";
import { useToast } from "@/hooks/use-toast";
import { usePlanLimitToast } from "@/hooks/usePlanLimitToast";
import { parseCurrencyInput, todayLocal } from "@/lib/utils";

interface TransferDialogProps {
  open: boolean;
  onClose: () => void;
}

const today = todayLocal;

/**
 * Transferência entre contas próprias (ex.: pagar a fatura do cartão com a conta corrente).
 * Antes isso virava um gasto e uma receita; aqui o saldo das contas muda e os totais, não.
 * Contas conectadas ao banco ficam de fora: o saldo delas vem do banco.
 */
export function TransferDialog({ open, onClose }: TransferDialogProps) {
  const { data: accounts = [] } = useOwnAccounts();
  const createTransfer = useCreateTransfer();
  const { toast } = useToast();
  const showPlanLimit = usePlanLimitToast();

  const [fromAccountId, setFromAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState("");

  const manualAccounts = accounts.filter((account) => account.source !== "open_finance");
  const hasConnectedAccounts = accounts.some((account) => account.source === "open_finance");

  useEffect(() => {
    if (open) {
      setFromAccountId("");
      setToAccountId("");
      setAmount("");
      setDate(today());
      setDescription("");
    }
  }, [open]);

  const handleSave = async () => {
    const value = parseCurrencyInput(amount);

    if (!fromAccountId || !toAccountId) {
      toast({ title: "Escolha a conta de origem e a de destino", variant: "destructive" });
      return;
    }
    if (fromAccountId === toAccountId) {
      toast({ title: "Escolha duas contas diferentes", variant: "destructive" });
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      toast({ title: "Informe um valor maior que zero", variant: "destructive" });
      return;
    }

    try {
      await createTransfer.mutateAsync({
        fromAccountId,
        toAccountId,
        amount: value,
        date,
        ...(description.trim() ? { description: description.trim() } : {}),
      });
      toast({ title: "Transferência registrada!" });
      onClose();
    } catch (error: unknown) {
      if (showPlanLimit(error)) return;
      toast({
        title: "Erro ao registrar a transferência",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => { if (!next) onClose(); }}
      title="Nova transferência"
      description="Mova dinheiro entre suas contas. O saldo muda, mas não conta como gasto nem receita."
      onSubmit={handleSave}
      submitLabel="Transferir"
      submitting={createTransfer.isPending}
      submitDisabled={manualAccounts.length < 2}
    >
      {manualAccounts.length < 2 && (
        <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground" role="note">
          {hasConnectedAccounts
            ? "Para transferir você precisa de pelo menos duas contas cadastradas por você. As contas conectadas ao banco já trazem os movimentos e o saldo do banco."
            : "Para transferir você precisa de pelo menos duas contas. Cadastre outra em Contas."}
        </p>
      )}

      <div className="grid min-w-0 grid-cols-1 items-end gap-2 sm:grid-cols-[1fr_auto_1fr]">
        <div className="min-w-0">
          <Label>De</Label>
          <Select value={fromAccountId} onValueChange={setFromAccountId}>
            <SelectTrigger className="mt-1" aria-label="Conta de origem"><SelectValue placeholder="Origem" /></SelectTrigger>
            <SelectContent>
              {manualAccounts.map((account) => (
                <SelectItem key={account.id} value={account.id} disabled={account.id === toAccountId}>{accountOptionLabel(account)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <ArrowRight className="mb-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
        <div className="min-w-0">
          <Label>Para</Label>
          <Select value={toAccountId} onValueChange={setToAccountId}>
            <SelectTrigger className="mt-1" aria-label="Conta de destino"><SelectValue placeholder="Destino" /></SelectTrigger>
            <SelectContent>
              {manualAccounts.map((account) => (
                <SelectItem key={account.id} value={account.id} disabled={account.id === fromAccountId}>{accountOptionLabel(account)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="transfer-amount">Valor (R$)</Label>
          <Input
            id="transfer-amount"
            type="text"
            inputMode="decimal"
            placeholder="0,00"
            className="mt-1"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        <div>
          <Label>Data</Label>
          <DateInput className="mt-1" value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
      </div>

      <div>
        <Label htmlFor="transfer-note">Observação (opcional)</Label>
        <Input
          id="transfer-note"
          placeholder="Ex: Fatura de novembro"
          className="mt-1"
          maxLength={120}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
    </FormDialog>
  );
}
