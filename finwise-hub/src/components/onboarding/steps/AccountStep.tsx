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

export function AccountStep({ onDone }: { onDone: () => void }) {
  const createAccount = useCreateAccount();
  const { toast } = useToast();
  const { enabled: canConnectBank } = useOpenFinanceConnections();
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("checking");
  const [institutionId, setInstitutionId] = useState<string | null>(null);

  const handleSave = async () => {
    if (!name.trim()) {
      toast({ title: "Informe um nome para a conta", variant: "destructive" });
      return;
    }

    if (!institutionId) {
      toast({ title: "Selecione a instituição", variant: "destructive" });
      return;
    }

    try {
      // Toda conta nasce zerada: o saldo vem das transações.
      await createAccount.mutateAsync({ name: name.trim(), type, institutionId });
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
      <Button className="w-full" onClick={handleSave} disabled={createAccount.isPending}>
        {createAccount.isPending ? "Criando..." : "Criar conta"}
      </Button>
    </div>
  );
}
