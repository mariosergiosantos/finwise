import { useEffect, useState } from "react";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUpdateFinancingBalance, type Financing } from "@/hooks/useFinancings";
import { useToast } from "@/hooks/use-toast";
import { parseCurrencyInput } from "@/lib/utils";

// Número vindo da API para o campo de texto no formato brasileiro (1250.5 -> "1250,5").
const toField = (value: number) => String(value).replace(".", ",");

interface FinancingBalanceDialogProps {
  /** Financiamento a atualizar; `null` mantém o diálogo fechado. */
  financing: Financing | null;
  onClose: () => void;
}

/**
 * Corrige quanto ainda falta pagar. O pagamento em si não é registrado aqui: ele aparece nas
 * transações da conta, e este diálogo só acompanha o saldo devedor que o banco informa.
 */
export function FinancingBalanceDialog({ financing, onClose }: FinancingBalanceDialogProps) {
  const updateBalance = useUpdateFinancingBalance();
  const { toast } = useToast();
  const [outstanding, setOutstanding] = useState("");
  const [paid, setPaid] = useState("");

  useEffect(() => {
    if (!financing) return;
    setOutstanding(toField(financing.outstanding_amount));
    setPaid(String(financing.installments_paid));
  }, [financing]);

  const handleSubmit = async () => {
    if (!financing) return;
    const outstandingAmount = parseCurrencyInput(outstanding);
    if (!Number.isFinite(outstandingAmount) || outstandingAmount < 0) {
      toast({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
      return;
    }
    const installmentsPaid = Number(paid);
    if (!Number.isInteger(installmentsPaid) || installmentsPaid < 0 || installmentsPaid > financing.installments_total) {
      toast({ title: `As parcelas pagas vão de 0 a ${financing.installments_total}`, variant: "destructive" });
      return;
    }

    try {
      await updateBalance.mutateAsync({ id: financing.id, outstanding_amount: outstandingAmount, installments_paid: installmentsPaid });
      toast({ title: "Saldo atualizado!" });
      onClose();
    } catch {
      toast({ title: "Erro ao atualizar o saldo", variant: "destructive" });
    }
  };

  return (
    <FormDialog
      open={!!financing}
      onOpenChange={(open) => !open && onClose()}
      title="Atualizar saldo devedor"
      description="O pagamento das parcelas aparece nas transações da conta. Aqui você só corrige quanto ainda falta pagar."
      size="sm"
      onSubmit={handleSubmit}
      submitLabel="Salvar"
      submitting={updateBalance.isPending}
    >
      <div>
        <Label htmlFor="fin-balance-outstanding">Saldo devedor (R$)</Label>
        <Input
          id="fin-balance-outstanding"
          type="text"
          inputMode="decimal"
          className="mt-1"
          value={outstanding}
          onChange={(event) => setOutstanding(event.target.value)}
        />
      </div>
      <div>
        <Label htmlFor="fin-balance-paid">Parcelas pagas</Label>
        <Input
          id="fin-balance-paid"
          type="text"
          inputMode="numeric"
          className="mt-1"
          value={paid}
          onChange={(event) => setPaid(event.target.value.replace(/\D/g, ""))}
        />
        {financing && <p className="mt-1 text-xs text-muted-foreground">de {financing.installments_total} parcelas</p>}
      </div>
    </FormDialog>
  );
}
