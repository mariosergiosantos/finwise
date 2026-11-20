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
import { useCompleteGoal, type Goal } from "@/hooks/useGoals";
import { useToast } from "@/hooks/use-toast";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";

interface CompleteGoalDialogProps {
  goal: Goal;
  onClose: () => void;
}

/** Conclui a meta à mão (o backend já tinha a rota): útil quando o objetivo foi atingido por fora do app. */
export function CompleteGoalDialog({ goal, onClose }: CompleteGoalDialogProps) {
  const complete = useCompleteGoal();
  const { toast } = useToast();
  const formatCurrency = useFormatCurrency();
  const belowTarget = goal.currentAmount < goal.targetAmount;

  const handleConfirm = async (event: React.MouseEvent) => {
    // Mantém o diálogo aberto se falhar, para a pessoa tentar de novo.
    event.preventDefault();
    try {
      await complete.mutateAsync(goal.id);
      toast({ title: "Meta concluída!" });
      onClose();
    } catch (error: unknown) {
      toast({
        title: "Não foi possível concluir a meta",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  return (
    <AlertDialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Concluir a meta {goal.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            A meta passa a aparecer como concluída.
            {belowTarget &&
              ` Ela ainda não chegou ao valor de ${formatCurrency(goal.targetAmount)} (hoje está em ${formatCurrency(goal.currentAmount)}).`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={complete.isPending}>Cancelar</AlertDialogCancel>
          <AlertDialogAction disabled={complete.isPending} onClick={handleConfirm}>
            Concluir meta
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
