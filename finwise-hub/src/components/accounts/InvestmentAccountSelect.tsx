import { useEffect, useState } from "react";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { InstitutionSelect } from "@/components/institutions/InstitutionSelect";
import { useToast } from "@/hooks/use-toast";
import { useCreateAccount, useOwnAccounts, type Account } from "@/hooks/useAccounts";
import { usePlanLimitToast } from "@/hooks/usePlanLimitToast";
import { investmentAccountLabel } from "./investment-account-label";

const NEW = "__new__";
const DEFAULT_NAME = "Investimentos";

interface InvestmentAccountSelectProps {
  /** Id da conta de investimentos escolhida. */
  value: string | null;
  onChange: (account: Account) => void;
  id?: string;
}

function NewInvestmentAccountDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (account: Account) => void;
}) {
  const { toast } = useToast();
  const showPlanLimit = usePlanLimitToast();
  const createAccount = useCreateAccount();
  const [name, setName] = useState(DEFAULT_NAME);
  const [institutionId, setInstitutionId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(DEFAULT_NAME);
    setInstitutionId(null);
  }, [open]);

  const handleSubmit = async () => {
    if (!name.trim()) {
      toast({ title: "Informe o nome da conta", variant: "destructive" });
      return;
    }
    if (!institutionId) {
      toast({ title: "Selecione a instituição", variant: "destructive" });
      return;
    }

    try {
      const account = await createAccount.mutateAsync({ name: name.trim(), type: "investment", institutionId });
      toast({ title: "Conta de investimentos criada!" });
      onCreated(account);
      onOpenChange(false);
    } catch (error: unknown) {
      if (showPlanLimit(error)) return;
      toast({ title: "Erro ao criar a conta de investimentos", variant: "destructive" });
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title="Nova conta de investimentos"
      description="É nela que ficam os seus investimentos: uma conta por instituição, como a corretora ou o banco."
      onSubmit={handleSubmit}
      submitLabel="Criar conta"
      submitting={createAccount.isPending}
    >
      <div className="space-y-1.5">
        <Label htmlFor="investment-account-name">Nome</Label>
        <Input id="investment-account-name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="investment-account-institution">Instituição *</Label>
        <InstitutionSelect id="investment-account-institution" required value={institutionId} onChange={setInstitutionId} />
      </div>
    </FormDialog>
  );
}

/**
 * Escolhe a conta de investimentos a que o investimento fica atrelado (só contas do próprio usuário,
 * do tipo Investimento). Uma conta nova nasce pelo diálogo, sem sair do formulário.
 */
export function InvestmentAccountSelect({ value, onChange, id }: InvestmentAccountSelectProps) {
  const { data: accounts = [] } = useOwnAccounts();
  const [creating, setCreating] = useState(false);

  const options = accounts.filter((account) => account.type === "investment");
  // Conta atual que não está na lista (arquivada, por exemplo) segue selecionada para não ser perdida.
  const missingCurrent = value !== null && !options.some((account) => account.id === value);

  const handleChange = (next: string) => {
    if (next === NEW) {
      setCreating(true);
      return;
    }
    const chosen = options.find((account) => account.id === next);
    if (chosen) onChange(chosen);
  };

  return (
    <>
      <Select value={value ?? undefined} onValueChange={handleChange}>
        <SelectTrigger id={id} className="mt-1"><SelectValue placeholder="Selecione a conta de investimentos" /></SelectTrigger>
        <SelectContent>
          {missingCurrent && <SelectItem value={value}>Conta atual (indisponível)</SelectItem>}
          {options.map((account) => (
            <SelectItem key={account.id} value={account.id}>{investmentAccountLabel(account)}</SelectItem>
          ))}
          <SelectItem value={NEW}>+ Nova conta de investimentos…</SelectItem>
        </SelectContent>
      </Select>
      <NewInvestmentAccountDialog open={creating} onOpenChange={setCreating} onCreated={onChange} />
    </>
  );
}
