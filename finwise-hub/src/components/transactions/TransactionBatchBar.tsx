import { useState } from "react";
import { Tags, Trash2, X } from "lucide-react";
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
import { FormDialog } from "@/components/ui/form-dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useFlatCategories } from "@/hooks/useUserCategories";
import { useBatchTransactions, type BatchSkipReason, type BatchTransactionsResult } from "@/hooks/useTransactions";

const SKIP_REASON_TEXT: Record<BatchSkipReason, string> = {
  notFound: "já não existiam",
  readOnly: "as transações do banco não podem ser excluídas",
  conflict: "um aporte ou resgate de investimento não pode ser excluído se há movimentos posteriores na posição",
  transferLocked: "as pontas de transferência não podem ter a categoria alterada",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** O que o aviso diz: o que foi feito e, se houve, o que ficou de fora e por quê. */
function summarize(result: BatchTransactionsResult, done: [string, string]) {
  const skipped = result.skipped.length;
  const title = skipped === 0
    ? plural(result.done, ...done)
    : `${plural(result.done, ...done)}, ${plural(skipped, "ignorada", "ignoradas")}`;
  const reasons = [...new Set(result.skipped.map((item) => item.reason))].map((reason) => SKIP_REASON_TEXT[reason]);

  return { title, description: reasons.length > 0 ? `Ficaram de fora: ${reasons.join("; ")}.` : undefined };
}

/**
 * Barra das ações em lote sobre as transações selecionadas na tabela: mudar a categoria de todas ou
 * excluí-las. Quem decide o que cada item aceita é o servidor (as mesmas regras da ação individual).
 */
export function TransactionBatchBar({ ids, onClear }: { ids: string[]; onClear: () => void }) {
  // Os hooks só entram em cena com algo selecionado (a página inteira renderiza esta barra sempre).
  return ids.length === 0 ? null : <BatchBarContent ids={ids} onClear={onClear} />;
}

function BatchBarContent({ ids, onClear }: { ids: string[]; onClear: () => void }) {
  const batch = useBatchTransactions();
  const { toast } = useToast();
  const { data: categories = [] } = useFlatCategories();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [categorizing, setCategorizing] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [subCategoryId, setSubCategoryId] = useState("");

  const fail = () => toast({ title: "Não foi possível concluir a ação", description: "Nada foi perdido: tente de novo.", variant: "destructive" });

  const handleDelete = async () => {
    setConfirmDelete(false);
    try {
      const result = await batch.mutateAsync({ action: "delete", ids });
      toast(summarize(result, ["transação excluída", "transações excluídas"]));
      onClear();
    } catch {
      fail();
    }
  };

  const handleCategorize = async () => {
    try {
      const result = await batch.mutateAsync({ action: "categorize", ids, categoryId, subCategoryId });
      toast(summarize(result, ["transação recategorizada", "transações recategorizadas"]));
      setCategorizing(false);
      setCategoryId("");
      setSubCategoryId("");
      onClear();
    } catch {
      fail();
    }
  };

  const count = ids.length;
  return (
    <>
      <div
        role="region"
        aria-label="Ações em lote"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 px-4 py-2"
      >
        <span className="text-sm font-medium">{count === 1 ? "1 selecionada" : `${count} selecionadas`}</span>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" className="gap-2" onClick={() => setCategorizing(true)}>
            <Tags className="h-4 w-4" /> Mudar categoria
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-negative"
            aria-label="Excluir selecionadas"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 className="h-4 w-4" /> Excluir
          </Button>
          <Button variant="ghost" size="sm" className="gap-2" onClick={onClear}>
            <X className="h-4 w-4" /> Limpar seleção
          </Button>
        </div>
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{`Excluir ${plural(count, "transação", "transações")}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              As transferências, os aportes em meta e os movimentos de investimento são desfeitos por inteiro.
              As transações do banco não podem ser excluídas e ficam de fora. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-negative hover:bg-negative/90" onClick={handleDelete}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <FormDialog
        open={categorizing}
        onOpenChange={setCategorizing}
        title="Mudar categoria"
        description={`A nova categoria vale para ${plural(count, "transação selecionada", "transações selecionadas")}.`}
        onSubmit={handleCategorize}
        submitLabel="Aplicar"
        submittingLabel="Aplicando..."
        submitting={batch.isPending}
        submitDisabled={!categoryId || !subCategoryId}
      >
        <div>
          <Label>Categoria *</Label>
          <Select value={categoryId} onValueChange={(value) => { setCategoryId(value); setSubCategoryId(""); }}>
            <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
            <SelectContent>
              {categories.filter((c) => !c.parentId).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Subcategoria *</Label>
          <Select value={subCategoryId} onValueChange={setSubCategoryId}>
            <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
            <SelectContent>
              {categories.filter((c) => c.parentId === categoryId).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </FormDialog>
    </>
  );
}
