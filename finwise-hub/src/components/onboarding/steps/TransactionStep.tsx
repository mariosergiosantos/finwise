import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { parseCurrencyInput, todayLocal } from "@/lib/utils";
import { isConnectedAccount, manualEntryAccountLabel, useOwnAccounts } from "@/hooks/useAccounts";
import { useCreateTransaction } from "@/hooks/useTransactions";
import { useFlatCategories } from "@/hooks/useUserCategories";

export function TransactionStep({ onDone }: { onDone: () => void }) {
  const createTransaction = useCreateTransaction();
  const { data: categories = [] } = useFlatCategories();
  const { data: accounts = [] } = useOwnAccounts();
  const { toast } = useToast();

  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<"income" | "expense">("expense");
  const [categoryId, setCategoryId] = useState("");
  const [transactionDate, setTransactionDate] = useState(todayLocal());
  const [accountId, setAccountId] = useState("");

  const rootCategories = categories.filter((category) => !category.parentId);

  const handleSave = async () => {
    const parsedAmount = parseCurrencyInput(amount);

    if (!description.trim() || !categoryId || Number.isNaN(parsedAmount)) {
      toast({ title: "Preencha descrição, valor e categoria", variant: "destructive" });
      return;
    }

    try {
      const category = categories.find((candidate) => candidate.id === categoryId);
      await createTransaction.mutateAsync({
        description: description.trim(),
        amount: parsedAmount,
        type,
        categoryId,
        category: category?.name ?? "",
        transactionDate,
        billingDate: transactionDate,
        accountId: accountId || null,
        status: "confirmed",
      });
      toast({ title: "Transação registrada!" });
      onDone();
    } catch (error: unknown) {
      toast({
        title: "Erro ao registrar transação",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor="onboarding-transaction-description">Descrição</Label>
        <Input
          id="onboarding-transaction-description"
          className="mt-1"
          placeholder="Ex.: Mercado do mês"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="onboarding-transaction-amount">Valor</Label>
          <Input
            id="onboarding-transaction-amount"
            className="mt-1"
            placeholder="0,00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div>
          <Label>Tipo</Label>
          <Select value={type} onValueChange={(value: "income" | "expense") => setType(value)}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="expense">Despesa</SelectItem>
              <SelectItem value="income">Receita</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div>
        <Label>Categoria</Label>
        <Select value={categoryId} onValueChange={setCategoryId}>
          <SelectTrigger className="mt-1"><SelectValue placeholder="Escolha uma categoria" /></SelectTrigger>
          <SelectContent>
            {rootCategories.map((category) => (
              <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label>Data</Label>
        <DateInput className="mt-1" value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} />
      </div>
      {accounts.length > 0 && (
        <div>
          <Label>Conta (opcional)</Label>
          <Select value={accountId} onValueChange={setAccountId}>
            <SelectTrigger className="mt-1"><SelectValue placeholder="Escolha uma conta" /></SelectTrigger>
            <SelectContent>
              {accounts.map((account) => (
                <SelectItem key={account.id} value={account.id} disabled={isConnectedAccount(account)}>{manualEntryAccountLabel(account)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <Button className="w-full" onClick={handleSave} disabled={createTransaction.isPending}>
        {createTransaction.isPending ? "Salvando..." : "Registrar transação"}
      </Button>
    </div>
  );
}
