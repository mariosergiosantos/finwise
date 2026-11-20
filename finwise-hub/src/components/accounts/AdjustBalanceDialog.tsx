import { useState } from "react";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAdjustAccountBalance } from "@/hooks/useAccounts";
import { useToast } from "@/hooks/use-toast";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { parseCurrencyInput, todayLocal } from "@/lib/utils";

interface AdjustBalanceDialogProps {
  /** A conta a ajustar, com o saldo que o FinWise calcula hoje; `null` fecha o diálogo. */
  account: { id: string; name: string; balance: number } | null;
  onClose: () => void;
}

const INVALID_AMOUNT = "Informe um valor válido, como 1.250,50";

/**
 * Acerta o saldo de uma conta manual para o valor real. O servidor lança só a diferença, como um
 * ajuste que mexe no saldo mas não conta como receita nem gasto (nem na cota do plano).
 */
export function AdjustBalanceDialog({ account, onClose }: AdjustBalanceDialogProps) {
  const adjust = useAdjustAccountBalance();
  const { toast } = useToast();
  const formatCurrency = useFormatCurrency();
  const [value, setValue] = useState("");

  if (!account) return null;

  const target = value.trim() ? parseCurrencyInput(value) : NaN;
  const deltaCents = Number.isFinite(target) ? Math.round(target * 100) - Math.round(account.balance * 100) : null;

  const handleSubmit = async () => {
    if (!Number.isFinite(target)) {
      toast({ title: INVALID_AMOUNT, variant: "destructive" });
      return;
    }
    if (deltaCents === 0) {
      toast({ title: "O saldo já confere" });
      onClose();
      return;
    }

    try {
      await adjust.mutateAsync({ id: account.id, balance: target, date: todayLocal() });
      toast({ title: "Saldo ajustado!" });
      onClose();
    } catch (error: unknown) {
      toast({
        title: "Não foi possível ajustar o saldo",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  return (
    <FormDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Ajustar saldo"
      description={`Informe quanto a conta ${account.name} tem de verdade hoje.`}
      size="sm"
      onSubmit={handleSubmit}
      submitLabel="Ajustar saldo"
      submitting={adjust.isPending}
    >
      <p className="text-sm text-muted-foreground">
        Saldo no FinWise: <span className="num font-medium text-foreground">{formatCurrency(account.balance)}</span>
      </p>
      <div>
        <Label htmlFor="adjust-balance-value">Saldo real da conta (R$)</Label>
        <Input
          id="adjust-balance-value"
          type="text"
          inputMode="decimal"
          placeholder="0,00"
          className="mt-1"
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </div>
      {deltaCents !== null && (
        <p role="note" className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          {deltaCents === 0
            ? "O saldo já confere: não há nada a ajustar."
            : `O FinWise vai lançar um ajuste de ${deltaCents > 0 ? "+" : "−"} ${formatCurrency(Math.abs(deltaCents) / 100)}. Ele corrige o saldo, mas não conta como receita nem gasto.`}
        </p>
      )}
    </FormDialog>
  );
}
