import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { InstitutionSelect } from "@/components/institutions/InstitutionSelect";
import { ConnectBankButton } from "@/components/open-finance/ConnectBankButton";
import { useOpenFinanceConnections } from "@/hooks/useOpenFinance";
import { ACCOUNT_TYPE_LABELS, useCreateAccount, type AccountType } from "@/hooks/useAccounts";
import { parseCurrencyInput } from "@/lib/utils";

export function AccountStep({ onDone }: { onDone: () => void }) {
  const createAccount = useCreateAccount();
  const { toast } = useToast();
  const { enabled: canConnectBank } = useOpenFinanceConnections();
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("checking");
  const [institutionId, setInstitutionId] = useState<string | null>(null);
  const [openingBalance, setOpeningBalance] = useState("");

  const handleSave = async () => {
    if (!name.trim()) {
      toast({ title: "Informe um nome para a conta", variant: "destructive" });
      return;
    }

    if (!institutionId) {
      toast({ title: "Selecione a instituição", variant: "destructive" });
      return;
    }

    // Saldo atual é opcional (e não existe para cartão): o servidor o lança como um ajuste.
    const wantsOpeningBalance = type !== "credit_card" && openingBalance.trim() !== "";
    const parsedBalance = wantsOpeningBalance ? parseCurrencyInput(openingBalance) : undefined;
    if (wantsOpeningBalance && !Number.isFinite(parsedBalance)) {
      toast({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
      return;
    }

    try {
      await createAccount.mutateAsync({
        name: name.trim(),
        type,
        institutionId,
        ...(parsedBalance ? { openingBalance: parsedBalance } : {}),
      });
      toast({ title: "Conta criada!" });
      onDone();
    } catch (error: unknown) {
      toast({
        title: "Erro ao criar conta",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="space-y-4">
      {canConnectBank && (
        <div className="space-y-2">
          <ConnectBankButton variant="outline" onConnected={onDone} />
          <p className="text-xs text-muted-foreground">Ou cadastre uma conta manualmente:</p>
        </div>
      )}
      <div>
        <Label htmlFor="onboarding-account-name">Nome</Label>
        <Input
          id="onboarding-account-name"
          className="mt-1"
          placeholder="Ex.: Conta principal"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div>
        <Label>Tipo</Label>
        <Select value={type} onValueChange={(value: AccountType) => setType(value)}>
          <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label htmlFor="onboarding-account-institution">Instituição *</Label>
        <InstitutionSelect id="onboarding-account-institution" required value={institutionId} onChange={setInstitutionId} />
      </div>
      {type !== "credit_card" && (
        <div>
          <Label htmlFor="onboarding-account-balance">Saldo atual (opcional)</Label>
          <Input
            id="onboarding-account-balance"
            className="mt-1"
            type="text"
            inputMode="decimal"
            placeholder="0,00"
            value={openingBalance}
            onChange={(e) => setOpeningBalance(e.target.value)}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Quanto há na conta hoje. Assim o painel já mostra o valor certo.
          </p>
        </div>
      )}
      <Button className="w-full" onClick={handleSave} disabled={createAccount.isPending}>
        {createAccount.isPending ? "Criando..." : "Criar conta"}
      </Button>
    </div>
  );
}
