import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import {
  useDismissTransferSuggestions,
  useResolveTransferSuggestion,
  useTransferSuggestions,
  type TransferSuggestion,
} from "@/hooks/useTransferSuggestions";
import { formatDate } from "@/lib/utils";

interface TransferSuggestionsDialogProps {
  open: boolean;
  onClose: () => void;
}

interface SuggestionGroup {
  expenseId: string;
  suggestions: TransferSuggestion[];
}

function groupByExpense(suggestions: TransferSuggestion[]): SuggestionGroup[] {
  const groups = new Map<string, SuggestionGroup>();
  for (const suggestion of suggestions) {
    const group = groups.get(suggestion.expense.id);
    if (group) group.suggestions.push(suggestion);
    else groups.set(suggestion.expense.id, { expenseId: suggestion.expense.id, suggestions: [suggestion] });
  }
  return [...groups.values()];
}

function SuggestionCard({ group }: { group: SuggestionGroup }) {
  const formatCurrency = useFormatCurrency();
  const resolve = useResolveTransferSuggestion();
  const dismiss = useDismissTransferSuggestions();
  const busy = resolve.isPending || dismiss.isPending;
  const [chosenId, setChosenId] = useState<string | null>(null);

  const [first] = group.suggestions;
  const { expense } = first;
  const ambiguous = group.suggestions.length > 1;
  const selectedId = ambiguous ? chosenId : first.id;

  const run = async (action: "accept" | "dismiss") => {
    try {
      if (action === "accept") {
        await resolve.mutateAsync({ id: selectedId as string, action });
      } else {
        // "Não é transferência" vale para a saída: descarta todas as alternativas num lote só.
        await dismiss.mutateAsync(group.suggestions.map((s) => s.id));
      }
    } catch {
      // O hook já avisa o usuário e atualiza a lista.
    }
  };

  return (
    <li className="space-y-3 rounded-md border bg-card p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground" title={expense.description}>{expense.description}</p>
          <p className="num text-xs text-muted-foreground">{formatDate(expense.date)}</p>
          <p className="truncate text-xs text-muted-foreground">Saiu de {expense.accountName}</p>
        </div>
        <span className="num shrink-0 text-sm font-medium text-foreground">{formatCurrency(expense.amount)}</span>
      </div>

      {first.kind === "self_pix" ? (
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground" role="note">
          Parece um PIX para você mesmo (a conta de destino não está no app)
        </p>
      ) : (
        <fieldset className="space-y-2" aria-label={ambiguous ? "Escolha a entrada correspondente" : "Entrada correspondente"}>
          {group.suggestions.map((s) => s.income && (
            <label
              key={s.id}
              className="flex min-w-0 items-start gap-2 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground"
            >
              {ambiguous && (
                <input
                  type="radio"
                  name={`counterpart-${group.expenseId}`}
                  className="mt-0.5 accent-primary"
                  checked={chosenId === s.id}
                  onChange={() => setChosenId(s.id)}
                />
              )}
              <span className="min-w-0">
                Entrou em {s.income.accountName} em {formatDate(s.income.date)}
                <span className="block truncate" title={s.income.description}>{s.income.description}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => run("dismiss")}>
          Não é transferência
        </Button>
        <Button type="button" size="sm" disabled={busy || !selectedId} onClick={() => run("accept")}>
          Confirmar transferência
        </Button>
      </div>
    </li>
  );
}

/**
 * Revisão das possíveis transferências entre as suas contas. Confirmar tira as duas pontas dos
 * totais de gastos e receitas; "Não é transferência" mantém tudo como está e não pergunta de novo.
 */
export function TransferSuggestionsDialog({ open, onClose }: TransferSuggestionsDialogProps) {
  const { data, isLoading, isError, refetch } = useTransferSuggestions();
  const groups = useMemo(() => groupByExpense(data ?? []), [data]);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col gap-0 p-0 sm:max-w-lg">
        <DialogHeader className="px-6 pb-4 pr-12 pt-6">
          <DialogTitle className="font-heading">Possíveis transferências</DialogTitle>
          <DialogDescription>
            Movimentos que parecem dinheiro passando entre suas contas. Confirmados, deixam de contar como gasto e receita.
          </DialogDescription>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto px-6 pb-4">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Carregando sugestões...</p>
          ) : isError ? (
            <div className="space-y-2">
              <p className="text-sm text-destructive" role="alert">Não foi possível carregar as sugestões.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => refetch()}>Tentar novamente</Button>
            </div>
          ) : groups.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma sugestão pendente.</p>
          ) : (
            <ul className="space-y-3">
              {groups.map((group) => <SuggestionCard key={group.expenseId} group={group} />)}
            </ul>
          )}
        </div>
        <DialogFooter className="border-t px-6 py-4">
          <Button type="button" variant="outline" onClick={onClose}>Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
