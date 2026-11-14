import { Pause, Play, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useDeleteRecurring, useRecurring, useSetRecurringActive, type RecurringRule } from "@/hooks/useRecurring";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { formatDate } from "@/lib/utils";

interface RecurringDialogProps {
  open: boolean;
  onClose: () => void;
}

function describeSchedule(rule: RecurringRule): string {
  if (rule.totalInstallments === null) return `Todo mês, dia ${rule.dayOfMonth}`;
  return `Parcela ${Math.min(rule.generated + (rule.active ? 1 : 0), rule.totalInstallments)} de ${rule.totalInstallments}`;
}

function RuleRow({ rule }: { rule: RecurringRule }) {
  const formatCurrency = useFormatCurrency();
  const setActive = useSetRecurringActive();
  const deleteRule = useDeleteRecurring();
  const isInstallment = rule.totalInstallments !== null;
  const finished = isInstallment && !rule.active;

  return (
    <li className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">{rule.description}</span>
          {finished && <Badge variant="positive">Quitado</Badge>}
          {!finished && !rule.active && <Badge variant="neutral">Pausado</Badge>}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {describeSchedule(rule)}
          {rule.category ? ` · ${rule.category}` : ""}
          {rule.account ? ` · ${rule.account}` : ""}
        </p>
        {rule.active && (
          <p className="text-xs text-muted-foreground">Próximo lançamento em {formatDate(rule.nextDueDate)}</p>
        )}
      </div>

      <span className={`num shrink-0 text-sm font-medium ${rule.type === "income" ? "text-positive" : "text-foreground"}`}>
        {rule.type === "income" ? "+" : "−"}
        {formatCurrency(rule.amount)}
      </span>

      {!isInstallment && (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-muted-foreground"
          aria-label={rule.active ? `Pausar ${rule.description}` : `Retomar ${rule.description}`}
          disabled={setActive.isPending}
          onClick={() => setActive.mutate({ id: rule.id, active: !rule.active })}
        >
          {rule.active ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </Button>
      )}

      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 text-muted-foreground hover:text-negative"
            aria-label={`Excluir ${rule.description}`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{isInstallment ? "Excluir parcelamento" : "Excluir lançamento fixo"}</AlertDialogTitle>
            <AlertDialogDescription>
              {isInstallment
                ? "As parcelas que faltam deixam de ser lançadas. O que já foi lançado continua nas suas transações."
                : "Os próximos meses deixam de ser lançados. O que já foi lançado continua nas suas transações."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-negative hover:bg-negative/90" onClick={() => deleteRule.mutate(rule.id)}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

/**
 * Lançamentos fixos (aluguel, salário, assinaturas) e parcelados. O servidor lança cada mês
 * sozinho quando a data chega; aqui a pessoa acompanha, pausa um fixo ou exclui a regra.
 */
export function RecurringDialog({ open, onClose }: RecurringDialogProps) {
  const { data: rules, isLoading } = useRecurring(open);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading">Fixos e parcelas</DialogTitle>
          <DialogDescription>
            Lançamentos que se repetem todo mês. Para criar um, use "Nova Transação" e escolha como ela se repete.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : !rules || rules.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Nenhum lançamento fixo ou parcelado ainda. Aluguel, salário e compras parceladas entram aqui sem você
            precisar digitar todo mês.
          </p>
        ) : (
          <ul className="divide-y">
            {rules.map((rule) => (
              <RuleRow key={rule.id} rule={rule} />
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
