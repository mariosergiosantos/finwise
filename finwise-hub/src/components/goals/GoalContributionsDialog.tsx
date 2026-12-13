import { useState } from "react";
import { Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { useDeleteContribution, useGoal, type Goal, type GoalContribution } from "@/hooks/useGoals";
import { useToast } from "@/hooks/use-toast";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { formatDate } from "@/lib/utils";

interface GoalContributionsDialogProps {
  goal: Goal;
  /** Meta de outro membro da família: dá para ver os aportes, não para excluir. */
  readOnly: boolean;
  onClose: () => void;
}

/**
 * Os aportes de uma meta, do mais recente para o mais antigo. Antes não havia onde vê-los nem como
 * desfazer um lançado por engano (o backend já tinha as rotas).
 */
export function GoalContributionsDialog({ goal, readOnly, onClose }: GoalContributionsDialogProps) {
  const detail = useGoal(goal.id);
  const deleteContribution = useDeleteContribution();
  const { toast } = useToast();
  const formatCurrency = useFormatCurrency();
  const [toDelete, setToDelete] = useState<GoalContribution | null>(null);

  const contributions = [...(detail.data?.contributions ?? [])].sort(
    (a, b) => new Date(b.contributedAt).getTime() - new Date(a.contributedAt).getTime(),
  );

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteContribution.mutateAsync({ goalId: goal.id, contributionId: toDelete.id });
      toast({ title: "Aporte excluído" });
    } catch (error: unknown) {
      toast({
        title: "Não foi possível excluir o aporte",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading">Aportes da meta</DialogTitle>
            <DialogDescription>{goal.name}</DialogDescription>
          </DialogHeader>

          {detail.isLoading ? (
            <div className="space-y-2" aria-label="Carregando aportes">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : detail.isError ? (
            <QueryErrorState title="Não foi possível carregar os aportes" description="" className="py-4" onRetry={() => detail.refetch()} />
          ) : contributions.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nenhum aporte registrado nesta meta.</p>
          ) : (
            <ul className="divide-y">
              {contributions.map((contribution) => (
                <li key={contribution.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="num text-sm font-medium text-foreground">{formatCurrency(contribution.amount)}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(contribution.contributedAt)}
                      {contribution.note ? ` · ${contribution.note}` : ""}
                    </p>
                  </div>
                  {!readOnly && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 shrink-0 text-muted-foreground hover:text-negative"
                      aria-label={`Excluir aporte de ${formatCurrency(contribution.amount)}`}
                      onClick={() => setToDelete(contribution)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => { if (!open) setToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir aporte</AlertDialogTitle>
            <AlertDialogDescription>
              O aporte{toDelete ? ` de ${formatCurrency(toDelete.amount)}` : ""} sai da meta e o progresso volta ao que era. Se ele
              moveu dinheiro, a movimentação entre contas também será desfeita e os saldos voltam ao que eram. Esta ação não
              pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-negative hover:bg-negative/90" onClick={handleDelete}>
              Excluir aporte
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
