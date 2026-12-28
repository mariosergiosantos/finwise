import { Check, Pencil, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";
import type { DisplayTransaction } from "./display-transaction";

interface TransactionRowActionsProps {
  tx: DisplayTransaction;
  onConfirm: (tx: DisplayTransaction) => void;
  onEdit: (tx: DisplayTransaction) => void;
  onDelete: (id: string) => void;
  /** Abre o vínculo com o lançamento original (estorno de compra, devolução de Pix). */
  onRefund: (tx: DisplayTransaction) => void;
  /**
   * Na tabela os botões só aparecem ao passar o mouse; no celular não existe hover, então a lista
   * em cartões os mantém sempre visíveis.
   */
  alwaysVisible?: boolean;
}

/** Confirmar categoria, editar e excluir uma transação (tabela no desktop, cartão no celular). */
export function TransactionRowActions({ tx, onConfirm, onEdit, onDelete, onRefund, alwaysVisible = false }: TransactionRowActionsProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-end gap-1 transition-opacity",
        !alwaysVisible && "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
      )}
    >
      {tx.needsReview && (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-positive hover:text-positive"
          aria-label="Confirmar categoria"
          onClick={e => { e.stopPropagation(); onConfirm(tx); }}
        >
          <Check className="h-4 w-4" />
        </Button>
      )}
      {!tx.isTransfer && (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          aria-label="Editar transação"
          onClick={e => { e.stopPropagation(); onEdit(tx); }}
        >
          <Pencil className="h-4 w-4" />
        </Button>
      )}
      {!tx.isTransfer && !tx.excludedFromTotals && (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          aria-label="Estorno ou devolução"
          title="Estorno ou devolução"
          onClick={e => { e.stopPropagation(); onRefund(tx); }}
        >
          <Undo2 className="h-4 w-4" />
        </Button>
      )}
      {!tx.connected && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-negative"
              aria-label="Excluir transação"
              onClick={e => e.stopPropagation()}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent onClick={e => e.stopPropagation()}>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {tx.isGoalContribution
                  ? "Excluir aporte em meta"
                  : tx.isInvestmentMovement
                    ? "Excluir movimento de investimento"
                    : tx.isTransfer ? "Excluir transferência" : "Excluir Transação"}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {tx.isGoalContribution
                  ? "O aporte inteiro será desfeito: o movimento nas contas e o valor somado na meta saem juntos, e os saldos e o progresso voltam ao que eram. Esta ação não pode ser desfeita."
                  : tx.isInvestmentMovement
                    ? "O movimento inteiro será desfeito: o saldo da conta e o valor da posição voltam ao que eram. Se a posição ficaria negativa, a exclusão é recusada. Esta ação não pode ser desfeita."
                    : tx.isTransfer
                      ? "A transferência será excluída nas duas contas e os saldos voltam ao que eram. Esta ação não pode ser desfeita."
                      : "Tem certeza que deseja excluir esta transação? Esta ação não pode ser desfeita."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction className="bg-negative hover:bg-negative/90" onClick={() => onDelete(tx.id)}>
                Excluir
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
