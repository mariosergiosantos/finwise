import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { parseCurrencyInput } from "@/lib/utils";
import { useUpsertBudget } from "@/hooks/useBudgets";
import { useFlatCategories } from "@/hooks/useUserCategories";

export function BudgetStep({ onDone }: { onDone: () => void }) {
  const upsertBudget = useUpsertBudget();
  const { data: categories = [] } = useFlatCategories();
  const { toast } = useToast();

  const [categoryId, setCategoryId] = useState("");
  const [monthlyLimit, setMonthlyLimit] = useState("");

  const rootCategories = categories.filter((category) => !category.parentId);

  const handleSave = async () => {
    const parsedLimit = parseCurrencyInput(monthlyLimit);

    if (!categoryId || Number.isNaN(parsedLimit)) {
      toast({ title: "Escolha uma categoria e informe o limite", variant: "destructive" });
      return;
    }

    try {
      await upsertBudget.mutateAsync({
        categoryId,
        monthlyLimit: parsedLimit,
        month: null,
        year: null,
      });
      toast({ title: "Orçamento criado!" });
      onDone();
    } catch (error: unknown) {
      toast({
        title: "Erro ao criar orçamento",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="space-y-4">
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
        <Label htmlFor="onboarding-budget-limit">Limite mensal</Label>
        <Input
          id="onboarding-budget-limit"
          className="mt-1"
          placeholder="0,00"
          value={monthlyLimit}
          onChange={(e) => setMonthlyLimit(e.target.value)}
        />
        <p className="text-xs text-muted-foreground mt-1">Vale para todos os meses até você mudar.</p>
      </div>
      <Button className="w-full" onClick={handleSave} disabled={upsertBudget.isPending}>
        {upsertBudget.isPending ? "Salvando..." : "Criar orçamento"}
      </Button>
    </div>
  );
}
